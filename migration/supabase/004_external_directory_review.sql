-- REVIEW ONLY. Do not apply until the production catalog and roles are approved.
-- Owner provisions a separate LOGIN secret for premia_directory_reader after review.
begin;
set local search_path = pg_catalog;
create role premia_directory_owner nologin noinherit nobypassrls;
create role premia_directory_reader nologin noinherit nobypassrls;
create schema transport_api;
revoke all on schema transport_api from public, anon, authenticated, service_role, authenticator;
grant usage on schema transport_api to premia_directory_reader;
grant usage on schema transport to premia_directory_owner;

grant select (school_id,id,role,active) on transport.app_users to premia_directory_owner;
grant select (school_id,name,class_name,route_id,active) on transport.students to premia_directory_owner;
grant select (school_id,id,name) on transport.routes to premia_directory_owner;

create policy directory_actor on transport.app_users for select to premia_directory_owner
  using (active and id = current_setting('premia.directory_actor',true)
    and role in ('admin','transport_admin','transport_supervisor'));
create policy directory_students on transport.students for select to premia_directory_owner
  using (active and school_id = current_setting('premia.directory_school',true)
    and details->>'dataClassification' is distinct from 'demo');
create policy directory_routes on transport.routes for select to premia_directory_owner
  using (school_id = current_setting('premia.directory_school',true)
    and details->>'dataClassification' is distinct from 'demo');

create function transport_api.external_student_directory(actor_id text)
returns table (name text, cls text, route text)
language plpgsql security definer
set search_path = pg_catalog
set row_security = on
as $$
declare actor_school text;
begin
  perform set_config('premia.directory_actor', actor_id, true);
  perform set_config('premia.directory_school', '', true);
  select u.school_id into actor_school from transport.app_users as u where u.id = actor_id;
  if actor_school is null then
    raise exception 'Directory access denied' using errcode = '42501';
  end if;
  perform set_config('premia.directory_school', actor_school, true);
  return query
    select s.name, coalesce(s.class_name,''), coalesce(r.name,'Unassigned')
    from transport.students s
    left join transport.routes r on r.school_id=s.school_id and r.id=s.route_id
    where s.school_id=actor_school and s.active
    order by s.name;
end $$;
-- Temporary schema CA permissions are required for ownership transfer.
grant usage, create on schema transport_api to premia_directory_owner;
alter function transport_api.external_student_directory(text) owner to premia_directory_owner;
revoke create on schema transport_api from premia_directory_owner;
revoke all on function transport_api.external_student_directory(text)
  from public, anon, authenticated, service_role, authenticator;
grant execute on function transport_api.external_student_directory(text) to premia_directory_reader;
commit;
