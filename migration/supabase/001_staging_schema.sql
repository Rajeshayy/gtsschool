-- Review draft. Run only on the independently approved direct staging endpoint.
-- staging_control.approved_target is provisioned separately by the staging owner.
begin;
set local search_path = pg_catalog;
do $$
declare expected_ref text := current_setting('premia.approved_project_ref', true);
        expected_nonce text := current_setting('premia.approved_staging_nonce', true);
begin
  if expected_ref is null or expected_ref !~ '^[a-z0-9]{20}$' or
     expected_nonce is null or expected_nonce !~ '^[a-f0-9]{64}$' or
     not exists (select 1 from pg_class where oid = to_regclass('staging_control.approved_target') and relkind = 'r') then
    raise exception 'Staging guard: project identity is not provisioned';
  end if;
  if current_user <> session_user or
     has_schema_privilege(session_user, 'staging_control', 'CREATE') or
     has_table_privilege(session_user, 'staging_control.approved_target', 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') or
     has_any_column_privilege(session_user, 'staging_control.approved_target', 'INSERT,UPDATE') or
     exists (select 1 from pg_roles r where pg_has_role(session_user,r.oid,'SET') and
       (r.rolsuper or has_schema_privilege(r.oid,'staging_control','CREATE') or
        has_table_privilege(r.oid,'staging_control.approved_target','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') or
        has_any_column_privilege(r.oid,'staging_control.approved_target','INSERT,UPDATE'))) then
    raise exception 'Staging guard: identity marker must be independently controlled';
  end if;
  if (select count(*) from staging_control.approved_target) <> 1 or
     not exists (select 1 from staging_control.approved_target
      where purpose = 'isolated-staging' and project_ref = expected_ref and approval_nonce = expected_nonce
        and database_name = current_database() and migration_role = session_user) then
    raise exception 'Staging guard: project identity mismatch';
  end if;
  if not exists (select 1 from pg_stat_ssl where pid = pg_backend_pid() and ssl) then
    raise exception 'Staging guard: direct database TLS is required';
  end if;
end $$;
create extension if not exists btree_gist with schema extensions;
set local search_path = pg_catalog, extensions;
create schema transport;
create schema transport_credentials;
create schema migration_review;

create table transport.schools (
  id text primary key,
  name text not null,
  service_timezone text not null default 'Asia/Kolkata',
  start_time time,
  end_time time,
  details jsonb not null default '{}'
);

create table transport.school_transport_settings (
  school_id text primary key references transport.schools(id),
  operating_start time,
  operating_end time,
  details jsonb not null default '{}'
);

create table transport.app_users (
  school_id text not null references transport.schools(id), id text not null, email text not null, full_name text not null, role text not null check (role in ('admin','transport_admin','transport_supervisor','ops','driver','parent')), active boolean not null, vehicle_id text, created_at timestamptz, updated_at timestamptz, details jsonb not null default '{}', primary key (school_id, id), unique (id), unique (school_id, id, role)
);

create table transport.routes (
  school_id text not null references transport.schools(id), id text not null, route_no integer not null check (route_no > 0), name text not null, route_code text, active boolean not null, geometry jsonb check (geometry is null or jsonb_typeof(geometry) = 'array'), details jsonb not null default '{}', primary key (school_id, id), unique (school_id,route_no)
);

create table transport.vehicles (
  school_id text not null references transport.schools(id), id text not null, registration text not null, bus_number text, status text, active boolean not null, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.drivers (
  school_id text not null references transport.schools(id), id text not null, name text not null, employee_id text, active boolean not null, user_id text, user_id_role text generated always as ('driver'::text) stored, foreign key (school_id, user_id, user_id_role) references transport.app_users(school_id, id, role) deferrable initially deferred, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.route_assignments (
  school_id text not null references transport.schools(id), id text not null, route_id text not null, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, driver_id text, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, effective_from date not null check (isfinite(effective_from)), effective_to date,
  assignment_period daterange generated always as (daterange(effective_from,effective_to,'[)')) stored,
  details jsonb not null default '{}', primary key (school_id, id), check (effective_to is null or effective_from is not null and effective_to > effective_from), check (effective_to is null or isfinite(effective_to)),
  unique (school_id,id,route_id,vehicle_id,assignment_period),
  constraint route_assignment_overlap exclude using gist (school_id with =, route_id with =, assignment_period with &&),
  constraint vehicle_assignment_overlap exclude using gist (school_id with =, vehicle_id with =, assignment_period with &&),
  constraint driver_assignment_overlap exclude using gist (school_id with =, driver_id with =, assignment_period with &&) where (driver_id is not null)
);

create table transport.route_stops (
  school_id text not null references transport.schools(id), id text not null, route_id text not null, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, ordinal integer not null check (ordinal > 0), name text not null, pickup_time time, drop_time time, latitude double precision check (latitude between -90 and 90), longitude double precision check (longitude between -180 and 180), coordinates_verified boolean not null default false, details jsonb not null default '{}', primary key (school_id, id), unique (school_id,route_id,ordinal), check (not coordinates_verified or (latitude is not null and longitude is not null))
);

create table transport.route_pickup_points (
  school_id text not null references transport.schools(id), id text not null, route_id text not null, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, name text not null, schematic_position numeric not null check (schematic_position between 0 and 1), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.students (
  school_id text not null references transport.schools(id), id text not null, name text not null, admission_number text, class_name text, section text, active boolean not null, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, parent_user_id text, parent_user_id_role text generated always as ('parent'::text) stored, foreign key (school_id, parent_user_id, parent_user_id_role) references transport.app_users(school_id, id, role) deferrable initially deferred, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.transport_teachers (
  school_id text not null references transport.schools(id), id text not null, name text not null, employee_id text not null, active boolean not null, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, details jsonb not null default '{}', primary key (school_id, id), check (not active or route_id is not null)
);

create table transport.transport_schedules (
  school_id text not null references transport.schools(id), id text not null, route_id text not null, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, driver_id text, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, shift text not null check (shift in ('AM','PM','Special')), departure_time time, arrival_time time, active boolean not null, created_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.trips (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, shift text not null check (shift in ('AM','PM','Special')), route_id text not null, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, driver_id text, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, status text check (status in ('Scheduled','Boarding','Started','In Progress','Delayed','Completed','Cancelled')), departure_time time, expected_arrival_time time, actual_arrival_time time, started_at timestamptz, ended_at timestamptz, details jsonb not null default '{}', primary key (school_id, id), unique (school_id,route_id,service_date,shift)
);

create table transport.trip_student_logs (
  school_id text not null references transport.schools(id), trip_id text not null, foreign key (school_id, trip_id) references transport.trips(school_id, id) deferrable initially deferred, student_id text not null, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, status text not null check (status in ('boarded','atschool','dropped','absent','returned')), boarded_at timestamptz, dropped_at timestamptz, recorded_at timestamptz, details jsonb not null default '{}', primary key (school_id,trip_id,student_id)
);

create table transport.driver_attendance (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, status text not null check (status in ('Present','Absent','Late','Half Day','Leave')), person_id text not null, foreign key (school_id, person_id) references transport.drivers(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, check_in time, check_out time, created_at timestamptz, updated_at timestamptz, details jsonb not null default '{}', primary key (school_id, id), unique (school_id,person_id,service_date)
);

create table transport.teacher_transport_attendance (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, status text not null check (status in ('Present','Absent','Late','Half Day','Leave')), person_id text not null, foreign key (school_id, person_id) references transport.transport_teachers(school_id, id) deferrable initially deferred, route_id text not null, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, 
  assignment_id text not null, assignment_period daterange not null,
  foreign key (school_id,assignment_id,route_id,vehicle_id,assignment_period) references transport.route_assignments(school_id,id,route_id,vehicle_id,assignment_period) on update cascade deferrable initially deferred,
  check (assignment_period @> service_date), check_in time, check_out time, created_at timestamptz, updated_at timestamptz, details jsonb not null default '{}', primary key (school_id, id), unique (school_id,person_id,service_date)
);

create table transport.legacy_attendance (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, status text not null check (status in ('Present','Absent','Late','Half Day','Leave')), person_type text not null check (person_type in ('driver','student','teacher')), source_person_id text not null, updated_at timestamptz, provenance text not null, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.student_transport_states (
  school_id text not null references transport.schools(id), id text not null, student_id text not null, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, service_date date not null, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.student_transport_events (
  school_id text not null references transport.schools(id), id text not null, student_id text not null, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, service_date date not null, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.student_transport_periods (
  school_id text not null references transport.schools(id), id text not null, student_id text not null, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, from_date date not null, to_date date, check (to_date is null or to_date > from_date), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.route_assignment_history (
  school_id text not null references transport.schools(id), id text not null, subject_route_id text not null, foreign key (school_id, subject_route_id) references transport.routes(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, driver_id text, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, service_date date not null, details jsonb not null default '{}', primary key (school_id, id), check (route_id is null or route_id = subject_route_id)
);

create table transport.pre_trip_checks (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, shift text not null check (shift in ('AM','PM','Special')), vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, checked_at timestamptz, unique (school_id,vehicle_id,service_date,shift), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.student_leaves (
  school_id text not null references transport.schools(id), id text not null, student_id text not null, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, from_date date not null, to_date date not null, check (to_date >= from_date), cancelled boolean, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.calendar_events (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, title text not null, event_type text, no_transport boolean, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.notices (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, published_at timestamptz, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.complaints (
  school_id text not null references transport.schools(id), id text not null, raised_by_user_id text, foreign key (school_id, raised_by_user_id) references transport.app_users(school_id, id) deferrable initially deferred, student_id text, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, driver_id text, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, status text, occurred_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.complaint_notes (
  school_id text not null references transport.schools(id), id text not null, complaint_id text not null, foreign key (school_id, complaint_id) references transport.complaints(school_id, id) deferrable initially deferred, occurred_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.fuel_logs (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, litres numeric, amount numeric, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.maintenance_jobs (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, opened_on date, closed_on date, status text, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.substitutes (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, route_id text not null, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, original_vehicle_id text, foreign key (school_id, original_vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, substitute_vehicle_id text, foreign key (school_id, substitute_vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, original_driver_id text, foreign key (school_id, original_driver_id) references transport.drivers(school_id, id) deferrable initially deferred, substitute_driver_id text, foreign key (school_id, substitute_driver_id) references transport.drivers(school_id, id) deferrable initially deferred, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.rfid_taps (
  school_id text not null references transport.schools(id), id text not null, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, student_id text, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, event_id text not null, occurred_at timestamptz, unique (school_id,event_id), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.telemetry (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, occurred_at timestamptz not null, latitude double precision, longitude double precision, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.tracking_points (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, driver_id text, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, trip_id text, foreign key (school_id, trip_id) references transport.trips(school_id, id) deferrable initially deferred, occurred_at timestamptz not null, latitude double precision not null check (latitude between -90 and 90), longitude double precision not null check (longitude between -180 and 180), source text not null check (source in ('gps_device','driver_app','manual')), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.alerts (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, occurred_at timestamptz, status text, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.alert_notes (
  school_id text not null references transport.schools(id), id text not null, alert_id text not null, foreign key (school_id, alert_id) references transport.alerts(school_id, id) deferrable initially deferred, occurred_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.daily_reports (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, saved_at timestamptz, unique (school_id,service_date), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.daily_report_rows (
  school_id text not null references transport.schools(id), id text not null, report_id text not null, foreign key (school_id, report_id) references transport.daily_reports(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, ordinal integer not null, unique (school_id,report_id,ordinal), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.pickup_drop_snapshots (
  school_id text not null references transport.schools(id), id text not null, service_date date not null, shift text not null check (shift in ('AM','PM','Special')), trip_id text, foreign key (school_id, trip_id) references transport.trips(school_id, id) deferrable initially deferred, route_id text, foreign key (school_id, route_id) references transport.routes(school_id, id) deferrable initially deferred, student_id text, foreign key (school_id, student_id) references transport.students(school_id, id) deferrable initially deferred, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.activities (
  school_id text not null references transport.schools(id), id text not null, created_at timestamptz, activity_type text, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.notifications (
  school_id text not null references transport.schools(id), id text not null, created_at timestamptz, category text, is_read boolean not null, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.monthly_report_recipients (
  school_id text not null references transport.schools(id), id text not null, recipient text not null, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.monthly_report_deliveries (
  school_id text not null references transport.schools(id), id text not null, report_month date not null check (extract(day from report_month) = 1), recipient text not null, status text, attempts integer, attempted_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.driver_profiles (
  school_id text not null references transport.schools(id), id text not null, driver_id text not null, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, unique (school_id,driver_id), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.supervisor_profiles (
  school_id text not null references transport.schools(id), id text not null, user_id text not null, user_role text generated always as ('transport_supervisor'::text) stored, foreign key (school_id,user_id,user_role) references transport.app_users(school_id,id,role) deferrable initially deferred, unique (school_id,user_id), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.vehicle_document_profiles (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, unique (school_id,vehicle_id), details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.vehicle_documents (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, document_kind text, expiry_date date, uploaded_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.vehicle_document_events (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text not null, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, document_id text, foreign key (school_id, document_id) references transport.vehicle_documents(school_id, id) deferrable initially deferred, occurred_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.vehicle_document_reminders (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, document_id text, foreign key (school_id, document_id) references transport.vehicle_documents(school_id, id) deferrable initially deferred, sent_at timestamptz, provider_id text, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.repair_complaints (
  school_id text not null references transport.schools(id), id text not null, driver_user_id text not null, driver_user_role text generated always as ('driver'::text) stored, foreign key (school_id,driver_user_id,driver_user_role) references transport.app_users(school_id,id,role) deferrable initially deferred, status text, created_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.vehicle_repairs (
  school_id text not null references transport.schools(id), id text not null, vehicle_id text, foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred, created_at timestamptz, details jsonb not null default '{}', primary key (school_id, id)
);

create table transport.document_objects (
  school_id text not null references transport.schools(id), id text not null, driver_id text, foreign key (school_id, driver_id) references transport.drivers(school_id, id) deferrable initially deferred, supervisor_user_id text, foreign key (school_id, supervisor_user_id) references transport.supervisor_profiles(school_id, user_id) deferrable initially deferred, vehicle_document_id text, foreign key (school_id, vehicle_document_id) references transport.vehicle_documents(school_id, id) deferrable initially deferred, repair_id text, foreign key (school_id, repair_id) references transport.vehicle_repairs(school_id, id) deferrable initially deferred, document_kind text not null, display_name text not null, mime_type text not null, byte_size bigint not null check (byte_size > 0), sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), bucket text not null, object_key text not null, uploaded_at timestamptz, check (num_nonnulls(driver_id,supervisor_user_id,vehicle_document_id,repair_id) = 1), unique (bucket,object_key), details jsonb not null default '{}', primary key (school_id, id)
);

alter table transport.app_users add constraint app_user_vehicle_fk foreign key (school_id, vehicle_id) references transport.vehicles(school_id, id) deferrable initially deferred;
create unique index app_user_email_unique on transport.app_users (lower(btrim(email)));
create unique index admission_unique on transport.students (school_id, upper(btrim(admission_number))) where nullif(btrim(admission_number),'') is not null;
create unique index transport_teacher_employee_unique on transport.transport_teachers (school_id, upper(btrim(employee_id)));
create unique index registration_unique on transport.vehicles (school_id, upper(btrim(registration)));
create index trip_date_scope on transport.trips (school_id, service_date, route_id);
create index student_route_scope on transport.students (school_id, route_id);
create index student_parent_scope on transport.students (school_id, parent_user_id);
create index trip_student_scope on transport.trip_student_logs (school_id, student_id, trip_id);
create index driver_day_scope on transport.driver_attendance (school_id, service_date, person_id);
create index teacher_day_scope on transport.teacher_transport_attendance (school_id, service_date, person_id);
create index vehicle_tracking_time on transport.tracking_points (school_id, vehicle_id, occurred_at desc);

create table transport_credentials.app_user_credentials (
  school_id text not null,
  user_id text not null,
  scrypt_hash text not null check (scrypt_hash ~ '^[0-9A-Fa-f]{32}:[0-9A-Fa-f]{128}$'),
  updated_at timestamptz,
  primary key (school_id, user_id),
  foreign key (school_id, user_id) references transport.app_users(school_id, id) deferrable initially deferred
);

create table migration_review.migration_runs (
  id text primary key,
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  state text not null check (state in ('review','approved','loaded','reconciled','rolled_back')),
  created_at timestamptz not null default now(),
  unique (source_sha256)
);
create table migration_review.migration_source_rows (
  run_id text not null references migration_review.migration_runs(id),
  source_path text not null,
  row_sha256 text not null check (row_sha256 ~ '^[0-9a-f]{64}$'),
  disposition text not null check (disposition in ('candidate','quarantined','archive_only','loaded')),
  target_table text,
  target_id text,
  primary key (run_id, source_path)
);
create table migration_review.migration_issues (
  run_id text not null,
  source_path text not null,
  issue_code text not null,
  primary key (run_id, source_path, issue_code),
  foreign key (run_id, source_path) references migration_review.migration_source_rows(run_id, source_path)
);

-- Referencing-column indexes for integrity checks and school-scoped joins.
create index app_users_fk_4 on transport.app_users (school_id, vehicle_id);
create index drivers_fk_2 on transport.drivers (school_id, user_id, user_id_role);
create index route_assignments_fk_3 on transport.route_assignments (school_id, route_id);
create index route_assignments_fk_4 on transport.route_assignments (school_id, vehicle_id);
create index route_assignments_fk_5 on transport.route_assignments (school_id, driver_id);
create index route_pickup_points_fk_2 on transport.route_pickup_points (school_id, route_id);
create index students_fk_4 on transport.students (school_id, parent_user_id, parent_user_id_role);
create index transport_teachers_fk_2 on transport.transport_teachers (school_id, route_id);
create index transport_schedules_fk_2 on transport.transport_schedules (school_id, route_id);
create index transport_schedules_fk_3 on transport.transport_schedules (school_id, vehicle_id);
create index transport_schedules_fk_4 on transport.transport_schedules (school_id, driver_id);
create index trips_fk_4 on transport.trips (school_id, vehicle_id);
create index trips_fk_5 on transport.trips (school_id, driver_id);
create index driver_attendance_fk_4 on transport.driver_attendance (school_id, route_id);
create index driver_attendance_fk_5 on transport.driver_attendance (school_id, vehicle_id);
create index teacher_transport_attendance_fk_4 on transport.teacher_transport_attendance (school_id, route_id);
create index teacher_transport_attendance_fk_5 on transport.teacher_transport_attendance (school_id, vehicle_id);
create index teacher_transport_attendance_fk_6 on transport.teacher_transport_attendance (school_id, assignment_id, route_id, vehicle_id, assignment_period);
create index student_transport_states_fk_2 on transport.student_transport_states (school_id, student_id);
create index student_transport_states_fk_3 on transport.student_transport_states (school_id, route_id);
create index student_transport_events_fk_2 on transport.student_transport_events (school_id, student_id);
create index student_transport_events_fk_3 on transport.student_transport_events (school_id, route_id);
create index student_transport_periods_fk_2 on transport.student_transport_periods (school_id, student_id);
create index student_transport_periods_fk_3 on transport.student_transport_periods (school_id, route_id);
create index route_assignment_history_fk_2 on transport.route_assignment_history (school_id, subject_route_id);
create index route_assignment_history_fk_3 on transport.route_assignment_history (school_id, route_id);
create index route_assignment_history_fk_4 on transport.route_assignment_history (school_id, vehicle_id);
create index route_assignment_history_fk_5 on transport.route_assignment_history (school_id, driver_id);
create index student_leaves_fk_2 on transport.student_leaves (school_id, student_id);
create index notices_fk_2 on transport.notices (school_id, route_id);
create index notices_fk_3 on transport.notices (school_id, vehicle_id);
create index complaints_fk_2 on transport.complaints (school_id, raised_by_user_id);
create index complaints_fk_3 on transport.complaints (school_id, student_id);
create index complaints_fk_4 on transport.complaints (school_id, route_id);
create index complaints_fk_5 on transport.complaints (school_id, vehicle_id);
create index complaints_fk_6 on transport.complaints (school_id, driver_id);
create index complaint_notes_fk_2 on transport.complaint_notes (school_id, complaint_id);
create index fuel_logs_fk_2 on transport.fuel_logs (school_id, vehicle_id);
create index maintenance_jobs_fk_2 on transport.maintenance_jobs (school_id, vehicle_id);
create index substitutes_fk_2 on transport.substitutes (school_id, route_id);
create index substitutes_fk_3 on transport.substitutes (school_id, original_vehicle_id);
create index substitutes_fk_4 on transport.substitutes (school_id, substitute_vehicle_id);
create index substitutes_fk_5 on transport.substitutes (school_id, original_driver_id);
create index substitutes_fk_6 on transport.substitutes (school_id, substitute_driver_id);
create index rfid_taps_fk_3 on transport.rfid_taps (school_id, route_id);
create index rfid_taps_fk_4 on transport.rfid_taps (school_id, vehicle_id);
create index rfid_taps_fk_5 on transport.rfid_taps (school_id, student_id);
create index telemetry_fk_2 on transport.telemetry (school_id, vehicle_id);
create index tracking_points_fk_2 on transport.tracking_points (school_id, vehicle_id);
create index tracking_points_fk_3 on transport.tracking_points (school_id, driver_id);
create index tracking_points_fk_4 on transport.tracking_points (school_id, trip_id);
create index alerts_fk_2 on transport.alerts (school_id, vehicle_id);
create index alerts_fk_3 on transport.alerts (school_id, route_id);
create index alert_notes_fk_2 on transport.alert_notes (school_id, alert_id);
create index daily_report_rows_fk_3 on transport.daily_report_rows (school_id, route_id);
create index pickup_drop_snapshots_fk_2 on transport.pickup_drop_snapshots (school_id, trip_id);
create index pickup_drop_snapshots_fk_3 on transport.pickup_drop_snapshots (school_id, route_id);
create index pickup_drop_snapshots_fk_4 on transport.pickup_drop_snapshots (school_id, student_id);
create index supervisor_profiles_fk_3 on transport.supervisor_profiles (school_id, user_id, user_role);
create index vehicle_documents_fk_2 on transport.vehicle_documents (school_id, vehicle_id);
create index vehicle_document_events_fk_2 on transport.vehicle_document_events (school_id, vehicle_id);
create index vehicle_document_events_fk_3 on transport.vehicle_document_events (school_id, document_id);
create index vehicle_document_reminders_fk_2 on transport.vehicle_document_reminders (school_id, vehicle_id);
create index vehicle_document_reminders_fk_3 on transport.vehicle_document_reminders (school_id, document_id);
create index repair_complaints_fk_2 on transport.repair_complaints (school_id, driver_user_id, driver_user_role);
create index vehicle_repairs_fk_2 on transport.vehicle_repairs (school_id, vehicle_id);
create index document_objects_fk_3 on transport.document_objects (school_id, driver_id);
create index document_objects_fk_4 on transport.document_objects (school_id, supervisor_user_id);
create index document_objects_fk_5 on transport.document_objects (school_id, vehicle_document_id);
create index document_objects_fk_6 on transport.document_objects (school_id, repair_id);

-- Staging is deny-by-default. Runtime policies/grants require a separately reviewed adapter.
do $$ declare entry record; begin
  for entry in select schemaname, tablename from pg_tables
    where schemaname in ('transport','transport_credentials','migration_review')
  loop
    execute format('alter table %I.%I enable row level security', entry.schemaname, entry.tablename);
    execute format('alter table %I.%I force row level security', entry.schemaname, entry.tablename);
    execute format('revoke all on table %I.%I from public', entry.schemaname, entry.tablename);
  end loop;
end $$;
revoke all on schema transport, transport_credentials, migration_review from public;
revoke all on schema transport, transport_credentials, migration_review from anon, authenticated, service_role, authenticator;
revoke all on all tables in schema transport, transport_credentials, migration_review from anon, authenticated, service_role, authenticator;
alter default privileges in schema transport, transport_credentials, migration_review
  revoke all on tables from public, anon, authenticated, service_role;
commit;
