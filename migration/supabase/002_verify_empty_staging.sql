-- Run on the approved empty staging target as a designated unfiltered audit role.
begin read only;
set local search_path = pg_catalog;
do $$
declare
  expected text[] := array[
    'migration_review.migration_issues',
    'migration_review.migration_runs',
    'migration_review.migration_source_rows',
    'transport.activities',
    'transport.alert_notes',
    'transport.alerts',
    'transport.app_users',
    'transport.calendar_events',
    'transport.complaint_notes',
    'transport.complaints',
    'transport.daily_report_rows',
    'transport.daily_reports',
    'transport.document_objects',
    'transport.driver_attendance',
    'transport.driver_profiles',
    'transport.drivers',
    'transport.fuel_logs',
    'transport.legacy_attendance',
    'transport.maintenance_jobs',
    'transport.monthly_report_deliveries',
    'transport.monthly_report_recipients',
    'transport.notices',
    'transport.notifications',
    'transport.pickup_drop_snapshots',
    'transport.pre_trip_checks',
    'transport.repair_complaints',
    'transport.rfid_taps',
    'transport.route_assignment_history',
    'transport.route_assignments',
    'transport.route_pickup_points',
    'transport.route_stops',
    'transport.routes',
    'transport.school_transport_settings',
    'transport.schools',
    'transport.student_leaves',
    'transport.student_transport_events',
    'transport.student_transport_periods',
    'transport.student_transport_states',
    'transport.students',
    'transport.substitutes',
    'transport.supervisor_profiles',
    'transport.teacher_transport_attendance',
    'transport.telemetry',
    'transport.tracking_points',
    'transport.transport_schedules',
    'transport.transport_teachers',
    'transport.trip_student_logs',
    'transport.trips',
    'transport.vehicle_document_events',
    'transport.vehicle_document_profiles',
    'transport.vehicle_document_reminders',
    'transport.vehicle_documents',
    'transport.vehicle_repairs',
    'transport.vehicles',
    'transport_credentials.app_user_credentials'
  ];
  namespaces text[] := array['migration_review','transport','transport_credentials'];
  api_roles text[] := array['anon','authenticated','service_role','authenticator'];
  related_roles oid[];
  actual text[];
  entry record;
  row_count bigint;
begin
  if (select count(*) from pg_roles where rolname = any(api_roles)) <> cardinality(api_roles) then
    raise exception 'Missing expected API roles';
  end if;

  select array_agg(distinct reachable.oid) into related_roles
    from pg_roles api cross join pg_roles reachable
    where api.rolname = any(api_roles)
      and (api.oid = reachable.oid or pg_has_role(api.oid, reachable.oid, 'SET'));
  if exists (select 1 from pg_roles where oid = any(related_roles) and rolsuper) then
    raise exception 'API role can reach a superuser role';
  end if;

  select array_agg(n.nspname || '.' || c.relname order by n.nspname, c.relname) into actual
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = any(namespaces) and c.relkind = 'r';
  if actual is distinct from expected or
     exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = any(namespaces) and c.relkind not in ('r','i')) or
     exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = any(namespaces)) then
    raise exception 'Unexpected staging object inventory';
  end if;

  if exists (select 1 from pg_namespace n cross join unnest(related_roles) as r(role_id)
    where n.nspname = any(namespaces) and (
      has_schema_privilege(r.role_id, n.oid, 'USAGE,CREATE') or
      exists (select 1 from aclexplode(coalesce(n.nspacl, acldefault('n',n.nspowner))) where grantee = 0))) then
    raise exception 'Unexpected API or PUBLIC schema access';
  end if;

  if exists (select 1 from pg_default_acl d
    left join pg_namespace n on n.oid = d.defaclnamespace
    cross join lateral aclexplode(d.defaclacl) a
    where (n.nspname = any(namespaces) or d.defaclnamespace = 0 and d.defaclrole in (
      select distinct c.relowner from pg_class c join pg_namespace s on s.oid = c.relnamespace
        where s.nspname = any(namespaces) and c.relkind = 'r'
    )) and d.defaclobjtype = 'r'
    and (a.grantee = 0 or a.grantee = any(related_roles)
      or exists (select 1 from unnest(related_roles) as r(role_id)
        where case when a.grantee = 0 then false else pg_has_role(r.role_id, a.grantee, 'USAGE') end))) then
    raise exception 'Unexpected API or PUBLIC default table privileges';
  end if;

  for entry in select n.nspname, c.oid, c.relname, c.relowner, c.relacl, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = any(namespaces) and c.relkind = 'r'
  loop
    if not entry.relrowsecurity or not entry.relforcerowsecurity or
      exists (select 1 from pg_policy where polrelid = entry.oid) then
      raise exception 'Unexpected RLS configuration on %.%', entry.nspname, entry.relname;
    end if;
    if row_security_active(entry.oid) then
      raise exception 'Verification requires an unfiltered audit role';
    end if;

    if exists (select 1 from aclexplode(coalesce(entry.relacl, acldefault('r',entry.relowner))) where grantee = 0)
        or exists (select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) acl
                    where a.attrelid = entry.oid and acl.grantee = 0)
        or exists (select 1 from unnest(related_roles) as r(role_id) where
        has_table_privilege(r.role_id, entry.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        or has_any_column_privilege(r.role_id, entry.oid, 'SELECT,INSERT,UPDATE,REFERENCES')) then
      raise exception 'Unexpected API or PUBLIC table/column access on %.%', entry.nspname, entry.relname;
    end if;

    execute format('select count(*) from %I.%I', entry.nspname, entry.relname) into row_count;
    if row_count <> 0 then raise exception 'Table is not empty: %.%', entry.nspname, entry.relname; end if;
  end loop;
end $$;
select schemaname, count(*) as empty_tables from pg_tables
where schemaname in ('transport','transport_credentials','migration_review') group by schemaname order by schemaname;
rollback;
