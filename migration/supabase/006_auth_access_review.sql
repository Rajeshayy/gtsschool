-- Review-only account access for hctvyzcofdjkevrtdpqg.
-- Run under a controlled migration identity. This script provisions no accounts or passwords.
begin;
set local search_path = pg_catalog;
create role premia_runtime nologin noinherit nobypassrls;
create role premia_auth_reader nologin noinherit nobypassrls;
create schema premia_auth;
revoke all on schema premia_auth from public;
grant usage on schema premia_auth to premia_runtime, premia_auth_reader;
grant usage on schema transport, transport_credentials to premia_auth_reader;
grant select (id, school_id, full_name, email, role, active, vehicle_id, details, created_at, updated_at)
  on transport.app_users to premia_auth_reader;
grant select (school_id, user_id, active, details) on transport.drivers to premia_auth_reader;
grant select (school_id, user_id, scrypt_hash) on transport_credentials.app_user_credentials to premia_auth_reader;

create policy auth_read_accounts on transport.app_users
  for select to premia_auth_reader using (details->>'dataClassification' is distinct from 'demo');
create policy auth_read_drivers on transport.drivers
  for select to premia_auth_reader using (details->>'dataClassification' is distinct from 'demo');
create policy auth_read_credentials on transport_credentials.app_user_credentials
  for select to premia_auth_reader using (true);

create unique index app_users_runtime_login_email on transport.app_users(lower(email))
  where details->>'dataClassification' is distinct from 'demo';

create function premia_auth.login_account(login_email text)
returns table(id text, school_id text, full_name text, email text, role text, active boolean, phone text,
  vehicle_id text, created_at timestamptz, updated_at timestamptz, scrypt_hash text, driver_inactive boolean)
language sql stable security definer set search_path = pg_catalog as $$
  select a.id, a.school_id, a.full_name, a.email, a.role, a.active, a.details->>'phone', a.vehicle_id,
    a.created_at, a.updated_at, case when a.active then c.scrypt_hash end,
    a.role = 'driver' and exists (
      select 1 from transport.drivers d where d.school_id = a.school_id
        and (d.user_id = a.id or lower(d.details->>'email') = lower(a.email))
        and (not d.active or d.details->>'availabilityStatus' = 'Inactive')
    )
  from transport.app_users a
  join transport_credentials.app_user_credentials c on c.school_id = a.school_id and c.user_id = a.id
  where lower(a.email) = lower(trim(login_email));
$$;

create function premia_auth.session_account(account_id text, account_school_id text)
returns table(id text, school_id text, full_name text, email text, role text, active boolean, phone text,
  vehicle_id text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select a.id, a.school_id, a.full_name, a.email, a.role, a.active, a.details->>'phone', a.vehicle_id,
    a.created_at, a.updated_at
  from transport.app_users a
  where a.id = account_id and a.school_id = account_school_id
    and exists (select 1 from transport_credentials.app_user_credentials c
                where c.user_id = a.id and c.school_id = a.school_id);
$$;

revoke all on function premia_auth.login_account(text), premia_auth.session_account(text,text) from public;
grant execute on function premia_auth.login_account(text), premia_auth.session_account(text,text) to premia_runtime;
grant create on schema premia_auth to premia_auth_reader;
-- Supabase migration users require SET permission to transfer ownership.
grant premia_auth_reader to current_user with set true;
alter function premia_auth.login_account(text) owner to premia_auth_reader;
alter function premia_auth.session_account(text,text) owner to premia_auth_reader;
-- Grant after ownership transfer because PostgreSQL rewrites old-owner ACLs.
set local role premia_auth_reader;
grant execute on function premia_auth.session_account(text,text) to session_user with grant option;
reset role;
grant premia_auth_reader to current_user with inherit false, set false;
revoke create on schema premia_auth from premia_auth_reader;
commit;
