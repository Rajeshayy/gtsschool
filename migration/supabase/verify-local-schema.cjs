"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const packageDir = path.resolve(process.argv[2]);
const { PGlite } = require(packageDir);
const { btree_gist } = require(path.join(packageDir, "dist/contrib/btree_gist.cjs"));
const ddl = fs.readFileSync(path.join(__dirname,"001_staging_schema.sql"),"utf8");
const verify = fs.readFileSync(path.join(__dirname,"002_verify_empty_staging.sql"),"utf8");
const ddlAsRole = ddl.replaceAll("session_user", "current_user");
const tlsPredicate = "not exists (select 1 from pg_stat_ssl where pid = pg_backend_pid() and ssl)";
assert(ddl.includes(tlsPredicate), "The hosted guard must require server-observed TLS.");
const markerStart = ddl.indexOf("current_user <> session_user");
const markerEnd = ddl.indexOf(" then",markerStart);
assert(markerStart >= 0 && markerEnd > markerStart);
const localDdl = (ddl.slice(0,markerStart) + "false" + ddl.slice(markerEnd)).replace(tlsPredicate,"false");
const project = "qa".repeat(10);
const nonce = "a".repeat(64);
const sqlStatements = [];

async function test() {
  const db = new PGlite({ database: "postgres", extensions: { btree_gist } });
  async function rejected(sql, pattern) {
    try { await assert.rejects(db.exec(sql), pattern); }
    finally { await db.exec("rollback;"); }
  }
  async function editThenCheck(setup, expected, teardown) {
    await db.exec(setup);
    await rejected(verify, expected);
    await db.exec(teardown);
  }
  async function fixture(sql, error) {
    if (error) await rejected("begin;" + base + sql + ";set constraints all immediate;rollback;", error);
    else await db.exec("begin;" + base + sql + ";set constraints all immediate;rollback;");
  }

  const base = [
    "insert into transport.schools(id,name) values ('s','Test school'),('other','Second test school');",
    "insert into transport.app_users(school_id,id,email,full_name,role,active) values",
    " ('s','parent','p@example.invalid','QA','parent',true),('s','driver','d@example.invalid','QA','driver',true),",
    " ('s','supervisor','s@example.invalid','QA','transport_supervisor',true);",
    "insert into transport.routes(school_id,id,route_no,name,active) values ('s','r1',1,'Test',true),('s','r2',2,'Test',true);",
    "insert into transport.vehicles(school_id,id,registration,active) values ('s','v1','QA1',true),('s','v2','QA2',true);",
    "insert into transport.drivers(school_id,id,name,active,user_id) values ('s','d1','QA',true,'driver'),('s','d2','QA',true,null);",
    "insert into transport.route_assignments(school_id,id,route_id,vehicle_id,driver_id,effective_from,effective_to)",
    " values ('s','a1','r1','v1','d1','2026-01-01','2026-02-01');",
    "insert into transport.transport_teachers(school_id,id,name,employee_id,active,route_id) values ('s','t1','QA','QA',true,'r1');",
  ].join("\n");
  const assignment = (route,bus,driver,from,to) =>
    "insert into transport.route_assignments(school_id,id,route_id,vehicle_id,driver_id,effective_from,effective_to) values " +
    "('s','a2','" + route + "','" + bus + "','" + driver + "','" + from + "','" + to + "')";

  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create role authenticator noinherit; " +
      "create role premia_staging_review; create schema extensions; create extension btree_gist with schema extensions; " +
      "grant usage on schema extensions to premia_staging_review;");
    await rejected(ddl, /Staging guard: project identity is not provisioned/);
    await db.exec("create schema staging_control; create table staging_control.approved_target(" +
      "project_ref text, approval_nonce text, database_name name, migration_role name, purpose text); " +
      "grant usage on schema staging_control to premia_staging_review; grant select on staging_control.approved_target to premia_staging_review;");
    await db.query("insert into staging_control.approved_target values ($1,$2,current_database(),'premia_staging_review','isolated-staging')",[project,nonce]);
    await db.exec("set role premia_staging_review;");
    await db.query("select set_config('premia.approved_project_ref',$1,false),set_config('premia.approved_staging_nonce',$2,false)",["x".repeat(20),nonce]);
    await rejected(ddlAsRole, /project identity mismatch/);
    await db.query("select set_config('premia.approved_project_ref',$1,false)",[project]);
    await rejected(ddlAsRole, /direct database TLS is required/);
    await db.exec("reset role;");
    await db.exec("grant update (approval_nonce) on staging_control.approved_target to premia_staging_review;");
    await db.exec("set role premia_staging_review;");
    await rejected(ddlAsRole, /independently controlled/);
    await db.exec("reset role;");
    await db.exec("revoke update (approval_nonce) on staging_control.approved_target from premia_staging_review;");
    await db.exec("reset role; update staging_control.approved_target set migration_role = session_user;");
    await db.exec(localDdl);
    await rejected(localDdl, /already exists/);
    sqlStatements.push("Missing or wrong identity, writable marker, non-TLS and reapply denied");
    await db.exec(verify);
    await db.exec("create role qa_filtered; grant usage on schema transport,migration_review,transport_credentials to qa_filtered; " +
      "grant select on all tables in schema transport,migration_review,transport_credentials to qa_filtered;");
    await db.exec("set role qa_filtered;");
    await rejected(verify, /unfiltered audit role/);
    await db.exec("reset role;");
    await rejected("begin; insert into transport.schools(id,name) values ('temporary','QA');" + verify, /Table is not empty/);

    await editThenCheck("grant usage on schema transport to anon;", /schema access/, "revoke usage on schema transport from anon;");
    await editThenCheck("grant select (id) on transport.students to public;", /table\/column access/, "revoke select (id) on transport.students from public;");
    await editThenCheck("grant truncate on transport.students to service_role;", /table\/column access/, "revoke truncate on transport.students from service_role;");
    await editThenCheck("grant select on transport.students to authenticated; grant authenticated to authenticator;", /table\/column access/,
      "revoke authenticated from authenticator; revoke select on transport.students from authenticated;");
    await editThenCheck("create policy unexpected on transport.students using (true);", /RLS configuration/, "drop policy unexpected on transport.students;");
    await editThenCheck("alter default privileges grant select on tables to anon;", /default table privileges/,
      "alter default privileges revoke select on tables from anon;");
    await editThenCheck("create view transport.unexpected as select 1;", /object inventory/, "drop view transport.unexpected;");
    sqlStatements.push("Exact inventory, deny-by-default RLS, effective grants, default grants, and physical emptiness checked");

    await fixture(assignment("r1","v2","d2","2026-01-15","2026-02-15"), /route_assignment_overlap/);
    await fixture(assignment("r2","v1","d2","2026-01-15","2026-02-15"), /vehicle_assignment_overlap/);
    await fixture(assignment("r2","v2","d1","2026-01-15","2026-02-15"), /driver_assignment_overlap/);
    await fixture(assignment("r1","v1","d1","2026-02-01","2026-03-01"));
    await fixture("insert into transport.app_users(school_id,id,email,full_name,role,active) values ('other','parent','other@example.invalid','QA','parent',true)",
      /duplicate key/);
    await fixture("insert into transport.students(school_id,id,name,active,parent_user_id) values ('s','student','QA',true,'driver')", /foreign key/);
    await fixture("insert into transport.drivers(school_id,id,name,active,user_id) values ('s','wrong-driver','QA',true,'parent')", /foreign key/);
    await fixture("insert into transport.supervisor_profiles(school_id,id,user_id) values ('s','profile','driver')", /foreign key/);
    await fixture("insert into transport.repair_complaints(school_id,id,driver_user_id) values ('s','complaint','parent')", /foreign key/);
    await fixture("insert into transport.students(school_id,id,name,active,parent_user_id) values ('other','student','QA',true,'parent')", /foreign key/);
    await fixture("insert into transport.students(school_id,id,name,active,parent_user_id) values ('s','student','QA',true,'parent')");
    const attend = d => "insert into transport.teacher_transport_attendance(school_id,id,service_date,status,person_id,route_id,vehicle_id,assignment_id,assignment_period) values " +
        "('s','mark','" + d + "','Present','t1','r1','v1','a1','[2026-01-01,2026-02-01)')";
    await fixture(attend("2026-03-01"), /check constraint/);
    await fixture(attend("2026-01-15").replace("'a1'","'missing'"), /foreign key/);
    await fixture(attend("2026-01-15"));
    await fixture(attend("2026-01-15")+";update transport.route_assignments set effective_to='2026-01-31' where id='a1'");
    await fixture(attend("2026-01-15")+";update transport.route_assignments set effective_to='2026-01-10' where id='a1'", /check constraint/);
    await fixture("insert into transport.trips(school_id,id,service_date,shift,route_id,vehicle_id,actual_arrival_time) values ('s','trip','2026-01-01','AM','r1','v1','09:30')");
    sqlStatements.push("Rolled-back synthetic checks for overlap, adjacent periods, role links, school isolation, legacy IDs, dated teacher attendance, and actual arrival");

    const results = await db.exec(verify);
    const tables = results.find(result => result.rows?.some(row => row.empty_tables !== undefined)).rows;
    const missing = await db.query(
      "select count(*)::int as count from pg_constraint fk join pg_class c on c.oid=fk.conrelid join pg_namespace n on n.oid=c.relnamespace " +
      "where fk.contype='f' and n.nspname in ('transport','transport_credentials') and not exists (select 1 from pg_index i " +
      "where i.indrelid=c.oid and i.indisvalid and i.indpred is null and i.indnkeyatts >= cardinality(fk.conkey) " +
      "and (i.indkey::smallint[])[0:cardinality(fk.conkey)-1]::text = fk.conkey::text)");
    assert.equal(missing.rows[0].count, 0);
    const version = await db.query("select current_setting('server_version') as version");
    console.log(JSON.stringify({ engine: version.rows[0].version, tables, testGroups: sqlStatements,
      uncoveredForeignKeys: missing.rows[0].count, dataImported: false, localTestDdlUsesAuditOwnerAndOmitsWireTls: true, localNegativeRoleTestsUseSetRole: true },null,2));
  } finally { await db.close(); }
}
test().catch(error => { console.error(error.message); process.exitCode=1; });
