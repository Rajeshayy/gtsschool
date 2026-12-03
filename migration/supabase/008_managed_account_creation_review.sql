-- Review only. Apply after 006 and 007 in an approved environment.
begin;
set local search_path = pg_catalog;
-- Register the custom placeholder before validating function SET options.
set local premia.account_creation_school = '';
create role premia_managed_account_creator nologin noinherit nobypassrls;
grant usage, create on schema premia_auth to premia_managed_account_creator;
grant execute on function premia_auth.session_account(text,text) to premia_managed_account_creator;
grant usage on schema transport, transport_credentials to premia_managed_account_creator;
grant insert on transport.app_users, transport.activities, transport.notifications,
  transport_credentials.app_user_credentials to premia_managed_account_creator;

create policy managed_create_accounts on transport.app_users for insert to premia_managed_account_creator
  with check (school_id = current_setting('premia.account_creation_school', true));
create policy managed_create_credentials on transport_credentials.app_user_credentials for insert to premia_managed_account_creator
  with check (school_id = current_setting('premia.account_creation_school', true));
create policy managed_create_activities on transport.activities for insert to premia_managed_account_creator
  with check (school_id = current_setting('premia.account_creation_school', true)
    and activity_type in ('parent_added','user_registered'));
create policy managed_create_notifications on transport.notifications for insert to premia_managed_account_creator
  with check (school_id = current_setting('premia.account_creation_school', true) and category = 'registration');

create function premia_auth.admin_create_account(actor_id text, school text, account_id text,
  account_name text, account_email text, account_role text, account_hash text, account_phone text,
  account_vehicle text, account_active boolean, activity_id text, notification_id text)
returns table(id text, school_id text, full_name text, email text, role text, active boolean,
  phone text, vehicle_id text, created_at timestamptz, updated_at timestamptz)
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  now_at timestamptz := statement_timestamp();
  normalized_email text := lower(trim(account_email));
  normalized_name text := trim(account_name);
begin
  if not exists (
    select 1 from premia_auth.session_account(actor_id, school) a where a.active and a.role = 'admin'
  ) then
    raise exception 'Managed account creation denied' using errcode = '42501';
  end if;
  perform set_config('premia.account_creation_school', school, true);
  insert into transport.app_users(id,school_id,full_name,email,role,active,vehicle_id,details,created_at,updated_at)
    values (account_id,school,normalized_name,normalized_email,account_role,account_active,account_vehicle,
      jsonb_build_object('phone',account_phone),now_at,now_at);
  insert into transport_credentials.app_user_credentials(school_id,user_id,scrypt_hash,updated_at)
    values (school,account_id,account_hash,now_at);
  insert into transport.activities(school_id,id,created_at,activity_type,details)
    values (school,activity_id,now_at,case when account_role='parent' then 'parent_added' else 'user_registered' end,
      jsonb_build_object('title','New '||account_role||' account','description',normalized_name||' ('||normalized_email||') registered as '||account_role,'actor',normalized_name));
  insert into transport.notifications(school_id,id,created_at,category,is_read,details)
    values (school,notification_id,now_at,'registration',false,
      jsonb_build_object('title','New user registration','message',normalized_name||' ('||normalized_email||') joined with role '||account_role||'.'));
  return query select account_id, school, normalized_name, normalized_email, account_role, account_active,
    account_phone, account_vehicle, now_at, now_at;
end $$;

revoke all on function premia_auth.admin_create_account(text,text,text,text,text,text,text,text,text,boolean,text,text) from public;
grant execute on function premia_auth.admin_create_account(text,text,text,text,text,text,text,text,text,boolean,text,text) to premia_runtime;
-- Supabase migration users require SET permission to transfer ownership.
grant premia_managed_account_creator to current_user with set true;
-- Verify transaction-local context under the actual definer role.
set local role premia_managed_account_creator;
select set_config('premia.account_creation_school','',true);
reset role;
alter function premia_auth.admin_create_account(text,text,text,text,text,text,text,text,text,boolean,text,text) owner to premia_managed_account_creator;
grant premia_managed_account_creator to current_user with inherit false, set false;
revoke create on schema premia_auth from premia_managed_account_creator;
commit;
