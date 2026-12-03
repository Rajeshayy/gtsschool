-- Owner-run read-only inventory. Run only in School_Transport_Project.
-- Returns catalog metadata, never student data or credentials.
begin read only;
set local search_path = pg_catalog;
select current_database() as database_name, current_setting('server_version') as postgres_version;
select n.nspname as schema_name, c.relname as relation_name, c.relkind as kind,
       c.relrowsecurity as rls, c.relforcerowsecurity as forced_rls
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public','transport','transport_credentials','migration_review','staging_control','transport_api')
  and c.relkind in ('r','p','v','m','f')
order by schema_name, relation_name;
select table_schema, table_name, column_name, data_type, udt_name, is_nullable, is_identity
from information_schema.columns
where (table_schema in ('public','transport') and table_name = 'schools')
order by table_schema, ordinal_position;
select n.nspname as schema_name, c.relname as table_name, co.conname as constraint_name,
       pg_get_constraintdef(co.oid) as definition
from pg_constraint co join pg_class c on c.oid = co.conrelid join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public','transport') and c.relname = 'schools'
order by schema_name, constraint_name;
select schemaname, tablename, policyname, permissive, roles, cmd
from pg_policies
where schemaname in ('public','transport','transport_credentials','migration_review','transport_api')
order by schemaname, tablename, policyname;
rollback;
