-- Review-only student registry and transport-assignment repository.
-- Target loepvqirejlkgsewzzkx. No source records or accounts are inserted.
begin;
set local search_path=pg_catalog;
create role premia_student_repository nologin noinherit nobypassrls;
grant usage,create on schema premia_auth to premia_student_repository;
grant usage on schema transport to premia_student_repository;
grant execute on function premia_auth.session_account(text,text) to premia_student_repository;
grant select on transport.students,transport.routes,transport.route_stops,transport.route_pickup_points,
 transport.vehicles,transport.drivers,transport.route_assignments,transport.school_transport_settings,
 transport.student_transport_states,transport.student_transport_events,transport.student_transport_periods
 to premia_student_repository;
grant select(id,school_id,full_name,email,role,active,details,created_at,updated_at)
 on transport.app_users to premia_student_repository;
grant insert,update on transport.students,transport.student_transport_states,transport.student_transport_events
 to premia_student_repository;
grant insert on transport.activities to premia_student_repository;
do $$ declare t text; begin
 foreach t in array array['students','routes','route_stops','route_pickup_points','vehicles','drivers',
 'route_assignments','school_transport_settings','student_transport_states','student_transport_events',
 'student_transport_periods'] loop
 execute format('create policy student_repository_scope on transport.%I to premia_student_repository
 using(school_id=current_setting(''premia.student_school'',true) and source_classification in (''actual'',''demo''))
 with check(school_id=current_setting(''premia.student_school'',true) and source_classification in (''actual'',''demo''))',t);
 end loop;
end $$;
create policy student_repository_parents on transport.app_users for select to premia_student_repository
 using(school_id=current_setting('premia.student_school',true) and role='parent');
create policy student_repository_audit on transport.activities for insert to premia_student_repository
 with check(school_id=current_setting('premia.student_school',true) and activity_type in ('student_added','student_updated'));

create function premia_auth.student_workspace(actor_id text,school text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare actor record; payload jsonb;
begin
 select * into actor from premia_auth.session_account(actor_id,school) a where a.active;
 if actor is null or actor.role not in ('admin','ops','transport_admin','parent') then
  raise exception 'Student access denied' using errcode='42501';
 end if;
 perform set_config('premia.student_school',school,true);
 select jsonb_build_object(
 'students',coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from transport.students s
  where s.school_id=school and (actor.role<>'parent' or s.parent_user_id=actor_id or
   (length(regexp_replace(coalesce(actor.phone,''),'[^0-9]','','g'))>=10 and
   right(regexp_replace(coalesce(s.details->>'parentPhone',''),'[^0-9]','','g'),10)=
   right(regexp_replace(actor.phone,'[^0-9]','','g'),10)))),'[]'::jsonb),
 'routes',coalesce((select jsonb_agg(to_jsonb(r) order by r.route_no,r.id) from transport.routes r where r.school_id=school),'[]'::jsonb),
 'vehicles',coalesce((select jsonb_agg(to_jsonb(v) order by v.id) from transport.vehicles v where v.school_id=school),'[]'::jsonb),
 'drivers',coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from transport.drivers d where d.school_id=school),'[]'::jsonb),
 'users',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'school_id',a.school_id,'full_name',a.full_name,
  'email',a.email,'role',a.role,'active',a.active,'details',jsonb_build_object('phone',a.details->'phone'),
  'created_at',a.created_at,'updated_at',a.updated_at) order by a.id)
  from transport.app_users a where a.school_id=school and (actor.role<>'parent' or a.id=actor_id)),'[]'::jsonb),
 'stops',coalesce((select jsonb_agg(to_jsonb(s) order by s.route_id,s.ordinal) from transport.route_stops s where s.school_id=school),'[]'::jsonb),
 'pickups',coalesce((select jsonb_agg(to_jsonb(p) order by p.route_id,p.schematic_position,p.id) from transport.route_pickup_points p where p.school_id=school),'[]'::jsonb),
 'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from transport.route_assignments a where a.school_id=school
  and a.assignment_period @> ((now() at time zone 'Asia/Kolkata')::date)),'[]'::jsonb),
 'states',coalesce((select jsonb_agg(to_jsonb(h) order by h.service_date,h.id) from transport.student_transport_states h where h.school_id=school),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(to_jsonb(h) order by h.service_date,(h.details->>'eventOrdinal')::int nulls last,h.id) from transport.student_transport_events h where h.school_id=school),'[]'::jsonb),
 'periods',coalesce((select jsonb_agg(to_jsonb(h) order by h.from_date,h.id) from transport.student_transport_periods h where h.school_id=school),'[]'::jsonb),
 'settings',coalesce((select jsonb_agg(to_jsonb(s)) from transport.school_transport_settings s where s.school_id=school),'[]'::jsonb)
 ) into payload;
 return payload||jsonb_build_object('version',md5(payload::text));
end $$;

create function premia_auth.save_student_workspace(actor_id text,school text,expected_version text,
 command text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare actor record; snapshot jsonb; change jsonb; value jsonb; previous transport.students%rowtype;
 history jsonb; entry jsonb; audit jsonb; record_id text; classification text; previous_value jsonb; allowed_fields text[];
begin
 perform pg_advisory_xact_lock(hashtextextended('account-school:'||school,0));
 select * into actor from premia_auth.session_account(actor_id,school) a where a.active;
 if actor is null or actor.role not in ('admin','ops','transport_admin','parent') then
  raise exception 'Student access denied' using errcode='42501';
 end if;
 if command not in ('add','admin_edit','transport_edit','location','bulk','delete') or command is null then
  raise exception 'Invalid student command' using errcode='42501';
 end if;
 if (command in ('admin_edit','delete') and actor.role<>'admin') or
    (command in ('add','bulk') and actor.role not in ('admin','ops','transport_admin')) or
    (command='transport_edit' and actor.role not in ('admin','transport_admin')) then
  raise exception 'Student operation forbidden' using errcode='42501';
 end if;
 snapshot:=premia_auth.student_workspace(actor_id,school);
 if snapshot->>'version' is distinct from expected_version then
  raise exception 'Student workspace changed' using errcode='40001';
 end if;
 perform set_config('premia.student_school',school,true);
 for change in select * from jsonb_array_elements(payload->'changes') loop
  record_id:=change->>'id'; value:=change->'student';
  select * into previous from transport.students s where s.school_id=school and s.id=record_id for update;
  if value='null'::jsonb then
   if command<>'delete' or previous.id is null then raise exception 'Invalid student removal' using errcode='42501'; end if;
   update transport.students s set active=false,details=s.details||jsonb_build_object('registryArchived',true,'archivedSource',change->'archived')
    where s.school_id=school and s.id=record_id;
  else
   if value->>'id' is distinct from record_id or value->>'schoolId' is distinct from school then
    raise exception 'Cross-school student identity' using errcode='42501';
   end if;
   if previous.id is null then
    if command not in ('add','bulk') then raise exception 'Student missing' using errcode='23503'; end if;
    classification:='demo';
   else
    if command in ('add','bulk','delete') then raise exception 'Student identity exists' using errcode='23505'; end if;
    classification:=previous.source_classification;
    if actor.role='parent' and not exists(select 1 from jsonb_array_elements(snapshot->'students') s where s->>'id'=record_id) then
     raise exception 'Parent relationship denied' using errcode='42501';
    end if;
    previous_value:=previous.details||jsonb_build_object('id',previous.id,'schoolId',previous.school_id,
       'name',previous.name,'studentCode',previous.admission_number,'cls',coalesce(previous.class_name,''),
       'section',previous.section,'routeId',previous.route_id,'parentUserId',previous.parent_user_id,'active',previous.active,
       'stop',coalesce(previous.details->>'stop',''),'address',coalesce(previous.details->>'address',''),
       'parentName',coalesce(previous.details->>'parentName',''),'parentPhone',coalesce(previous.details->>'parentPhone',''),
       'rfid',coalesce(previous.details->>'rfid',''),'rfidStatus',coalesce(nullif(previous.details->>'rfidStatus',''),'Blocked'),
       'lat',previous.details->'lat','lng',previous.details->'lng','consentRecorded',coalesce((previous.details->>'consentRecorded')::boolean,false));
    allowed_fields:=null;
    if actor.role='parent' then
     allowed_fields:=array['lat','lng','locSource','consentRecorded','consentAt'];
    elsif command='transport_edit' then
     allowed_fields:=array['routeId','pickupLocation','stop','dropStop','active'];
    elsif command='location' then
     allowed_fields:=array['lat','lng','locSource','consentRecorded','consentAt','routeId','stop','cls','address'];
    end if;
    if allowed_fields is not null and (value-allowed_fields) is distinct from (previous_value-allowed_fields) then
     raise exception 'Student fields forbidden' using errcode='42501';
    end if;
   end if;
   if actor.role='transport_admin' and value->>'routeId' is null then
    raise exception 'Transport route required' using errcode='23503';
   end if;
   if value->>'routeId' is not null and not exists(select 1 from transport.routes r where r.school_id=school
      and r.id=value->>'routeId' and r.active) then raise exception 'School route missing' using errcode='23503'; end if;
   if previous.id is null or value->>'routeId' is distinct from previous.route_id or
      value->>'pickupLocation' is distinct from previous.details->>'pickupLocation' or
      value->>'stop' is distinct from previous.details->>'stop' then
    if value->>'routeId' is null then
     if coalesce(value->>'pickupLocation',value->>'stop','')<>'' then
      raise exception 'Pickup requires route' using errcode='23503';
     end if;
    elsif not exists(
     select 1 from transport.route_pickup_points p where p.school_id=school and p.route_id=value->>'routeId'
       and p.name=coalesce(nullif(value->>'pickupLocation',''),value->>'stop')
     union all select 1 from transport.route_stops p where p.school_id=school and p.route_id=value->>'routeId'
       and p.name=coalesce(nullif(value->>'pickupLocation',''),value->>'stop')
    ) then raise exception 'School pickup missing' using errcode='23503'; end if;
   end if;
   if nullif(value->>'parentUserId','') is not null and not exists(select 1 from transport.app_users a
      where a.school_id=school and a.id=value->>'parentUserId' and a.role='parent') then
    raise exception 'School parent missing' using errcode='23503';
   end if;
   insert into transport.students(school_id,id,name,admission_number,class_name,section,route_id,parent_user_id,active,source_classification,details)
   values(school,record_id,value->>'name',nullif(value->>'studentCode',''),value->>'cls',value->>'section',
    value->>'routeId',nullif(value->>'parentUserId',''),(value->>'active')::boolean,classification,
    coalesce(previous.details,'{}'::jsonb)||(value-array['id','schoolId','name','studentCode','cls','section','routeId','parentUserId',
      'dataClassification','source_classification','registryArchived','archivedSource'])||
    jsonb_build_object('dataClassification',classification))
   on conflict(school_id,id) do update set name=excluded.name,admission_number=excluded.admission_number,
    class_name=excluded.class_name,section=excluded.section,route_id=excluded.route_id,parent_user_id=excluded.parent_user_id,
    active=excluded.active,details=excluded.details;
  end if;
 end loop;
 for history in select * from jsonb_array_elements(payload->'histories') loop
  record_id:=history->>'studentId';
  if not exists(select 1 from jsonb_array_elements(payload->'changes') c where c->>'id'=record_id) then
   raise exception 'Unexpected student history' using errcode='42501';
  end if;
  select source_classification into classification from transport.students s where s.school_id=school and s.id=record_id;
  for entry in select * from jsonb_array_elements(history->'states') loop
   insert into transport.student_transport_states(school_id,id,student_id,route_id,service_date,source_classification,details)
    values(school,entry->>'id',record_id,entry->'state'->>'routeId',(entry->>'date')::date,classification,
     (case when entry->'state'='null'::jsonb then '{}'::jsonb else (entry->'state')-'routeId' end)||jsonb_build_object('dataClassification',classification))
    on conflict(school_id,id) do update set route_id=excluded.route_id,details=excluded.details
    where student_transport_states.student_id=excluded.student_id and student_transport_states.service_date=excluded.service_date;
   if not found then raise exception 'Student history identity conflict' using errcode='23505'; end if;
  end loop;
  for entry in select * from jsonb_array_elements(history->'events') loop
   insert into transport.student_transport_events(school_id,id,student_id,route_id,service_date,source_classification,details)
    values(school,entry->>'id',record_id,entry->'state'->>'routeId',(entry->>'date')::date,classification,
     ((entry->'state')-'routeId')||jsonb_build_object('kind',entry->>'kind','eventOrdinal',entry->'ordinal','dataClassification',classification))
    on conflict(school_id,id) do update set details=excluded.details
     where student_transport_events.student_id=excluded.student_id
       and student_transport_events.service_date=excluded.service_date and student_transport_events.route_id is not distinct from excluded.route_id;
   if not found then raise exception 'Student event identity conflict' using errcode='23505'; end if;
  end loop;
 end loop;
 for audit in select * from jsonb_array_elements(payload->'activities') loop
  insert into transport.activities(school_id,id,created_at,activity_type,source_classification,details)
   values(school,audit->>'id',(audit->>'createdAt')::timestamptz,audit->>'type','demo',audit-array['id','createdAt','type']);
 end loop;
 return jsonb_build_object('saved',jsonb_array_length(payload->'changes'));
end $$;
revoke all on function premia_auth.student_workspace(text,text),
 premia_auth.save_student_workspace(text,text,text,text,jsonb) from public;
grant execute on function premia_auth.student_workspace(text,text),
 premia_auth.save_student_workspace(text,text,text,text,jsonb) to premia_runtime;
grant premia_student_repository to current_user with set true;
alter function premia_auth.student_workspace(text,text) owner to premia_student_repository;
alter function premia_auth.save_student_workspace(text,text,text,text,jsonb) owner to premia_student_repository;
grant premia_student_repository to current_user with inherit false,set false;
revoke create on schema premia_auth from premia_student_repository;
commit;
