-- Review-only extension of 006. Adds no accounts when applied.
begin;
set local search_path = pg_catalog;
create role premia_registration_writer nologin noinherit nobypassrls;
grant usage, create on schema premia_auth to premia_registration_writer;
grant usage on schema transport, transport_credentials to premia_registration_writer;
grant insert on transport.app_users, transport.activities, transport.notifications,
  transport_credentials.app_user_credentials to premia_registration_writer;

create policy registration_accounts on transport.app_users for insert to premia_registration_writer
  with check (school_id = '00000000-0000-0000-0000-00000000a001' and role in ('parent','ops','driver') and active);
create policy registration_credentials on transport_credentials.app_user_credentials for insert to premia_registration_writer
  with check (school_id = '00000000-0000-0000-0000-00000000a001');
create policy registration_activities on transport.activities for insert to premia_registration_writer
  with check (school_id = '00000000-0000-0000-0000-00000000a001' and activity_type in ('parent_added','user_registered'));
create policy registration_notifications on transport.notifications for insert to premia_registration_writer
  with check (school_id = '00000000-0000-0000-0000-00000000a001' and category = 'registration');

create function premia_auth.register_account(account_id text, account_name text, account_email text,
  account_role text, account_hash text, activity_id text, notification_id text)
returns table(id text, school_id text, full_name text, email text, role text, active boolean,
  phone text, vehicle_id text, created_at timestamptz, updated_at timestamptz)
language plpgsql security definer set search_path = pg_catalog as $$
declare
  school constant text := '00000000-0000-0000-0000-00000000a001';
  now_at timestamptz := statement_timestamp();
  normalized_email text := lower(trim(account_email));
begin
  if account_role is null or account_role not in ('parent','ops','driver') then
    raise exception 'Registration role is forbidden' using errcode = '42501';
  end if;
  insert into transport.app_users(id,school_id,full_name,email,role,active,created_at,updated_at)
    values (account_id,school,trim(account_name),normalized_email,account_role,true,now_at,now_at);
  insert into transport_credentials.app_user_credentials(school_id,user_id,scrypt_hash,updated_at)
    values (school,account_id,account_hash,now_at);
  insert into transport.activities(school_id,id,created_at,activity_type,details)
    values (school,activity_id,now_at,case when account_role='parent' then 'parent_added' else 'user_registered' end,
      jsonb_build_object('title','New '||account_role||' account','description',trim(account_name)||' ('||normalized_email||') registered as '||account_role,'actor',trim(account_name)));
  insert into transport.notifications(school_id,id,created_at,category,is_read,details)
    values (school,notification_id,now_at,'registration',false,
      jsonb_build_object('title','New user registration','message',trim(account_name)||' ('||normalized_email||') joined with role '||account_role||'.'));
  return query select account_id, school, trim(account_name), normalized_email, account_role, true,
       null::text, null::text, now_at, now_at;
end $$;
revoke all on function premia_auth.register_account(text,text,text,text,text,text,text) from public;
grant execute on function premia_auth.register_account(text,text,text,text,text,text,text) to premia_runtime;
-- Supabase migration users require SET permission to transfer ownership.
grant premia_registration_writer to current_user with set true;
alter function premia_auth.register_account(text,text,text,text,text,text,text) owner to premia_registration_writer;
grant premia_registration_writer to current_user with inherit false, set false;
revoke create on schema premia_auth from premia_registration_writer;
commit;
