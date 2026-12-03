-- Review only for loepvqirejlkgsewzzkx. No application data is imported.
begin;
set local search_path=pg_catalog;
-- The existing endTeacherTransport workflow retains an active teacher with no route.
-- Preserve its route foreign key while removing the incompatible active-route check.
alter table transport.transport_teachers drop constraint transport_teachers_check;
create role premia_attendance_repository nologin noinherit nobypassrls;
grant usage,create on schema premia_auth to premia_attendance_repository;
grant usage on schema transport to premia_attendance_repository;
grant execute on function premia_auth.session_account(text,text) to premia_attendance_repository;
grant premia_student_repository to current_user with set true;
set local role premia_student_repository;
grant execute on function premia_auth.student_workspace(text,text) to premia_attendance_repository;
reset role;
grant premia_student_repository to current_user with inherit false,set false;
grant select on transport.transport_teachers,transport.driver_attendance,transport.teacher_transport_attendance,
 transport.legacy_attendance,transport.trips,transport.trip_student_logs,transport.route_assignments to premia_attendance_repository;
grant insert,update on transport.transport_teachers,transport.driver_attendance,transport.teacher_transport_attendance
 to premia_attendance_repository;
grant delete on transport.driver_attendance,transport.teacher_transport_attendance,transport.legacy_attendance
 to premia_attendance_repository;
grant insert on transport.activities to premia_attendance_repository;
do $$ declare t text; begin
 foreach t in array array['transport_teachers','driver_attendance','teacher_transport_attendance',
 'legacy_attendance','trips','trip_student_logs','route_assignments'] loop
 execute format('create policy attendance_repository_scope on transport.%I to premia_attendance_repository
 using(school_id=current_setting(''premia.attendance_school'',true) and source_classification in (''actual'',''demo''))
 with check(school_id=current_setting(''premia.attendance_school'',true) and source_classification in (''actual'',''demo''))',t);
 end loop;
end $$;
create policy attendance_repository_audit on transport.activities for insert to premia_attendance_repository
 with check(school_id=current_setting('premia.attendance_school',true) and activity_type='settings_updated');

create function premia_auth.attendance_workspace(actor_id text,school text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare payload jsonb;
begin
 if not exists(select 1 from premia_auth.session_account(actor_id,school) a where a.active and a.role in ('admin','transport_admin')) then
  raise exception 'Attendance access denied' using errcode='42501';
 end if;
 perform set_config('premia.attendance_school',school,true);
 select jsonb_build_object(
  'student',premia_auth.student_workspace(actor_id,school),
  'teachers',coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from transport.transport_teachers t where t.school_id=school),'[]'::jsonb),
  'trips',coalesce((select jsonb_agg(to_jsonb(t) order by t.service_date,t.id) from transport.trips t where t.school_id=school),'[]'::jsonb),
  'logs',coalesce((select jsonb_agg(to_jsonb(t) order by t.trip_id,t.student_id) from transport.trip_student_logs t where t.school_id=school),'[]'::jsonb),
  'driverAttendance',coalesce((select jsonb_agg(to_jsonb(t) order by t.service_date,t.id) from transport.driver_attendance t where t.school_id=school),'[]'::jsonb),
  'teacherAttendance',coalesce((select jsonb_agg(to_jsonb(t) order by t.service_date,t.id) from transport.teacher_transport_attendance t where t.school_id=school),'[]'::jsonb),
  'legacy',coalesce((select jsonb_agg(to_jsonb(t) order by t.service_date,t.id) from transport.legacy_attendance t where t.school_id=school),'[]'::jsonb)
 ) into payload;
 return payload||jsonb_build_object('version',md5(payload::text));
end $$;

create function premia_auth.save_attendance_workspace(actor_id text,school text,expected_version text,payload jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare current_state jsonb; entry jsonb; bucket text; target text; member record; assignment record;
 prior_class text; identifier text; person text; day date; changed integer:=0;
begin
 perform pg_advisory_xact_lock(hashtextextended('account-school:'||school,0));
 current_state:=premia_auth.attendance_workspace(actor_id,school);
 if current_state->>'version' is distinct from expected_version then
  raise exception 'Attendance changed' using errcode='40001';
 end if;
 perform set_config('premia.attendance_school',school,true);
 if jsonb_array_length(payload->'teachers'->'removed')<>0 then
  raise exception 'Teacher deletion is not supported by this workflow' using errcode='42501';
 end if;
 for entry in select * from jsonb_array_elements(payload->'teachers'->'changed') loop
  if entry->>'schoolId' is distinct from school then raise exception 'Teacher school mismatch' using errcode='42501'; end if;
  if nullif(entry->>'routeId','') is not null and not exists(
   select 1 from jsonb_array_elements(current_state->'student'->'assignments') a where a->>'route_id'=entry->>'routeId'
  ) then raise exception 'Teacher route has no verified bus assignment' using errcode='23503'; end if;
  select source_classification into prior_class from transport.transport_teachers t where t.school_id=school and t.id=entry->>'id';
  insert into transport.transport_teachers(school_id,id,name,employee_id,active,route_id,source_classification,details)
   values(school,entry->>'id',entry->>'fullName',entry->>'teacherCode',(entry->>'active')::boolean,
    nullif(entry->>'routeId',''),coalesce(prior_class,'demo'),
    (entry-array['id','schoolId','fullName','teacherCode','active','routeId'])||jsonb_build_object('dataClassification',coalesce(prior_class,'demo')))
   on conflict(school_id,id) do update set route_id=excluded.route_id;
  changed:=changed+1;
 end loop;
 foreach bucket in array array['driver','teacher'] loop
  target:=case when bucket='driver' then 'driver_attendance' else 'teacher_transport_attendance' end;
  for entry in select * from jsonb_array_elements(payload->bucket->'changed') loop
   identifier:=entry->>'id';person:=entry->>'personId';day:=(entry->>'date')::date;
   if day>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Future attendance forbidden' using errcode='23514'; end if;
   if bucket='teacher' then
    select t.id,t.route_id into member from transport.transport_teachers t
     where t.school_id=school and t.id=person and t.active;
    if member is null or member.route_id is null then raise exception 'Teacher is not assigned' using errcode='23503'; end if;
   elsif not exists(select 1 from jsonb_array_elements(current_state->'student'->'drivers') d
     where d->>'id'=person and (d->>'active')::boolean and coalesce(d->'details'->>'availabilityStatus','')<>'Inactive') then
    raise exception 'Driver not found' using errcode='23503';
   end if;
   select * into assignment from transport.route_assignments a where a.school_id=school
    and a.route_id=entry->>'transportRouteId' and a.assignment_period @> day
    and (bucket='teacher' or a.driver_id=person);
   if bucket='teacher' and assignment.id is null then raise exception 'Historical teacher assignment missing' using errcode='23503'; end if;
   execute format('select source_classification from transport.%I where school_id=$1 and id=$2',target)
    into prior_class using school,identifier;
   if bucket='driver' then
    insert into transport.driver_attendance(school_id,id,person_id,service_date,status,route_id,vehicle_id,
     check_in,check_out,created_at,updated_at,source_classification,details)
    values(school,identifier,person,day,entry->>'status',nullif(entry->>'transportRouteId',''),assignment.vehicle_id,
     nullif(entry->>'checkIn','')::time,nullif(entry->>'checkOut','')::time,(entry->>'createdAt')::timestamptz,
     (entry->>'updatedAt')::timestamptz,coalesce(prior_class,'demo'),
     (entry-array['id','personId','date','status','transportRouteId','checkIn','checkOut','createdAt','updatedAt'])||
      jsonb_build_object('dataClassification',coalesce(prior_class,'demo')))
    on conflict(school_id,id) do update set status=excluded.status,check_in=excluded.check_in,check_out=excluded.check_out,
     updated_at=excluded.updated_at,details=excluded.details where driver_attendance.person_id=excluded.person_id and driver_attendance.service_date=excluded.service_date;
   else
    insert into transport.teacher_transport_attendance(school_id,id,person_id,service_date,status,route_id,vehicle_id,
     assignment_id,assignment_period,check_in,check_out,created_at,updated_at,source_classification,details)
    values(school,identifier,person,day,entry->>'status',assignment.route_id,assignment.vehicle_id,assignment.id,assignment.assignment_period,
     nullif(entry->>'checkIn','')::time,nullif(entry->>'checkOut','')::time,(entry->>'createdAt')::timestamptz,
     (entry->>'updatedAt')::timestamptz,coalesce(prior_class,'demo'),
     (entry-array['id','personId','date','status','transportRouteId','checkIn','checkOut','createdAt','updatedAt'])||
      jsonb_build_object('dataClassification',coalesce(prior_class,'demo')))
    on conflict(school_id,id) do update set status=excluded.status,check_in=excluded.check_in,check_out=excluded.check_out,
     updated_at=excluded.updated_at,details=excluded.details where teacher_transport_attendance.person_id=excluded.person_id
      and teacher_transport_attendance.service_date=excluded.service_date;
   end if;
   if not found then raise exception 'Attendance identity conflict' using errcode='23505'; end if;
   changed:=changed+1;
  end loop;
  for entry in select * from jsonb_array_elements(payload->bucket->'removed') loop
   execute format('delete from transport.%I where school_id=$1 and id=$2',target) using school,entry#>>'{}';
   changed:=changed+1;
  end loop;
 end loop;
 for entry in select * from jsonb_array_elements(payload->'legacyRemoved') loop
  delete from transport.legacy_attendance t where t.school_id=school and t.id=entry#>>'{}' and t.person_type in ('driver','teacher');
 end loop;
 if changed>0 then
  insert into transport.activities(school_id,id,created_at,activity_type,source_classification,details)
  values(school,gen_random_uuid()::text,now(),'settings_updated','demo',jsonb_build_object('title','Attendance updated','actorId',actor_id));
 end if;
 return jsonb_build_object('changed',changed);
end $$;
revoke all on function premia_auth.attendance_workspace(text,text),
 premia_auth.save_attendance_workspace(text,text,text,jsonb) from public;
grant execute on function premia_auth.attendance_workspace(text,text),
 premia_auth.save_attendance_workspace(text,text,text,jsonb) to premia_runtime;
grant premia_attendance_repository to current_user with set true;
alter function premia_auth.attendance_workspace(text,text) owner to premia_attendance_repository;
alter function premia_auth.save_attendance_workspace(text,text,text,jsonb) owner to premia_attendance_repository;
grant premia_attendance_repository to current_user with inherit false,set false;
revoke create on schema premia_auth from premia_attendance_repository;
commit;
