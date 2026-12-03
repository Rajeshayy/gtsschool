-- Review and test against current project loepvqirejlkgsewzzkx.
-- Requires 006, 007 and 008. Provisions no LOGIN role or account.
begin;
set local search_path=pg_catalog;
set local premia.account_school='';
create role premia_account_manager nologin noinherit nobypassrls;
grant usage,create on schema premia_auth to premia_account_manager;
grant execute on function premia_auth.session_account(text,text) to premia_account_manager;
grant usage on schema transport,transport_credentials to premia_account_manager;
grant select,update,delete on transport.app_users to premia_account_manager;
grant select,update,delete on transport_credentials.app_user_credentials to premia_account_manager;
grant insert on transport.activities to premia_account_manager;

create policy manager_accounts on transport.app_users to premia_account_manager
 using (school_id=current_setting('premia.account_school',true) and details->>'dataClassification' is distinct from 'demo')
 with check (school_id=current_setting('premia.account_school',true) and details->>'dataClassification' is distinct from 'demo');
create policy manager_credentials on transport_credentials.app_user_credentials to premia_account_manager
 using (school_id=current_setting('premia.account_school',true))
 with check (school_id=current_setting('premia.account_school',true));
create policy manager_activity on transport.activities for insert to premia_account_manager
 with check (school_id=current_setting('premia.account_school',true) and activity_type in ('user_updated','settings_updated'));

create function premia_auth.managed_accounts(actor_id text, school text, target_id text)
returns table(id text,school_id text,full_name text,email text,role text,active boolean,phone text,
 vehicle_id text,created_at timestamptz,updated_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog
as $$
begin
 if not exists(select 1 from premia_auth.session_account(actor_id,school) a where a.active and a.role='admin') then
  raise exception 'Account administration denied' using errcode='42501';
 end if;
 perform set_config('premia.account_school',school,true);
 return query select a.id,a.school_id,a.full_name,a.email,a.role,a.active,a.details->>'phone',
 a.vehicle_id,a.created_at,a.updated_at from transport.app_users a
 where a.school_id=school and (target_id is null or a.id=target_id) order by a.created_at,a.id;
end $$;

create function premia_auth.manage_account(actor_id text,school text,target_id text,operation text,
 input jsonb,audit_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $$
declare
 actor record;
 target transport.app_users%rowtype;
 next_role text;
 next_active boolean;
 active_admins integer;
 next_email text;
 now_at timestamptz:=statement_timestamp();
 title text:='User account updated';
 description text;
begin
 if operation is null or operation not in ('update','delete','profile','password') then
  return jsonb_build_object('error','Invalid account operation','status',400);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('account-school:'||school,0));
 select * into actor from premia_auth.session_account(actor_id,school) a where a.active;
 if actor is null or (operation in ('update','delete') and actor.role<>'admin') or
    (operation in ('profile','password') and actor_id<>target_id) then
  return jsonb_build_object('error','Access denied. Insufficient role permissions for this action.','status',403);
 end if;
 perform set_config('premia.account_school',school,true);
 select * into target from transport.app_users a where a.school_id=school and a.id=target_id for update;
 if not found then return jsonb_build_object('error','User not found','status',404); end if;
 if input ? 'expectedUpdatedAt' and date_trunc('milliseconds',target.updated_at) is distinct from (input->>'expectedUpdatedAt')::timestamptz then
  return jsonb_build_object('error','This account changed. Refresh and try again.','status',409);
 end if;
 if operation in ('profile','password') and input ?| array['role','active','email','vehicleId'] then
  return jsonb_build_object('error','Invalid profile fields','status',400);
 end if;
 if (operation='profile' and input ?| array['passwordHash','expectedHash']) or
    (operation='password' and input ?| array['fullName','phone']) then
  return jsonb_build_object('error','Invalid profile fields','status',400);
 end if;
 next_role:=case when operation='update' and nullif(input->>'role','') is not null then input->>'role' else target.role end;
 next_active:=case when operation='update' and input ? 'active' then (input->>'active')::boolean else target.active end;
 if next_role not in ('admin','transport_admin','transport_supervisor','ops','driver','parent') then
  return jsonb_build_object('error','Invalid role','status',400);
 end if;
 select count(*) into active_admins from transport.app_users a where a.school_id=school and a.role='admin' and a.active;
 if target.role='admin' and active_admins<=1 and
   (operation='delete' or (target.active and (next_role<>'admin' or not next_active))) then
  return jsonb_build_object('error',case when operation='delete' then 'Cannot delete the last active Admin account.'
   else 'Cannot demote or deactivate the last active Admin account.' end,'status',400);
 end if;
 if operation='password' and not exists(select 1 from transport_credentials.app_user_credentials c
    where c.school_id=school and c.user_id=target_id and c.scrypt_hash=input->>'expectedHash') then
  return jsonb_build_object('error','Current password is incorrect.','status',400);
 end if;
 if operation='delete' then
  delete from transport_credentials.app_user_credentials c where c.school_id=school and c.user_id=target_id;
  delete from transport.app_users a where a.school_id=school and a.id=target_id;
  title:='User removed';
  description:='Removed account '||target.full_name||' ('||target.email||')';
 else
  next_email:=coalesce(nullif(lower(trim(input->>'email')),''),target.email);
  update transport.app_users a set
   full_name=coalesce(nullif(trim(input->>'fullName'),''),a.full_name), email=next_email,
   role=next_role,active=next_active,
   vehicle_id=case when input ? 'vehicleId' then nullif(input->>'vehicleId','') else a.vehicle_id end,
   details=case when input ? 'phone' then jsonb_set(a.details,'{phone}',coalesce(input->'phone','null'::jsonb)) else a.details end,
   updated_at=now_at
  where a.school_id=school and a.id=target_id returning * into target;
  if input ? 'passwordHash' then
   update transport_credentials.app_user_credentials c set scrypt_hash=input->>'passwordHash',updated_at=now_at
    where c.school_id=school and c.user_id=target_id;
   if not found then raise exception 'Account credential missing' using errcode='23503'; end if;
  end if;
  description:=target.full_name||' ('||target.role||') — '||case when target.active then 'Active' else 'Inactive' end;
  if operation='password' then
   title:=case when actor.role='admin' then 'Admin password updated' else 'Transport Admin password changed' end;
   description:=target.email||case when actor.role='admin' then ' changed their password' else ' updated their account password' end;
  end if;
 end if;
 insert into transport.activities(school_id,id,created_at,activity_type,source_classification,details)
 values(school,audit_id,now_at,case when operation='password' then 'settings_updated' else 'user_updated' end,
 'actual',jsonb_build_object('title',title,'description',description,'actor',actor.full_name));
 if operation in ('delete','password') then return jsonb_build_object('ok',true); end if;
 return jsonb_build_object('user',jsonb_build_object('id',target.id,'schoolId',target.school_id,
 'fullName',target.full_name,'email',target.email,'role',target.role,'phone',target.details->'phone',
 'vehicleId',target.vehicle_id,'active',target.active,'createdAt',target.created_at,'updatedAt',target.updated_at));
end $$;

revoke all on function premia_auth.managed_accounts(text,text,text),premia_auth.manage_account(text,text,text,text,jsonb,text) from public;
grant execute on function premia_auth.managed_accounts(text,text,text),premia_auth.manage_account(text,text,text,text,jsonb,text) to premia_runtime;
-- Supabase migration users require SET permission to transfer ownership.
grant premia_account_manager to current_user with set true;
-- Verify transaction-local context under the actual definer role.
set local role premia_account_manager;
select set_config('premia.account_school','',true);
reset role;
alter function premia_auth.managed_accounts(text,text,text) owner to premia_account_manager;
alter function premia_auth.manage_account(text,text,text,text,jsonb,text) owner to premia_account_manager;
grant premia_account_manager to current_user with inherit false, set false;
revoke create on schema premia_auth from premia_account_manager;
commit;
