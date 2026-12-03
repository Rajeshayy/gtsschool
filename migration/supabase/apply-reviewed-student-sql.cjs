"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");
const projectRef = "loepvqirejlkgsewzzkx";
const reviewed = {
  student: { file: "011_student_repository_review.sql", role: "premia_student_repository", report: "STUDENT-SCHEMA-HOSTED-RESULT.json" },
  attendance: { file: "012_attendance_repository_review.sql", role: "premia_attendance_repository", report: "ATTENDANCE-SCHEMA-HOSTED-RESULT.json" },
};

async function applyReviewedSql(selection = "student") {
  const specification = reviewed[selection];
  if (!specification) throw Error("Unreviewed migration rejected.");
  const name = specification.file;
  if (process.argv.length !== 3 || process.argv[2] !== "--apply") throw Error("Use --apply after explicit approval.");
  loadEnvConfig(path.resolve(__dirname, "../.."), false, { info() {}, error() {} });
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") throw Error("Wrong project.");
  const client = new Client({ ...options, options: "-c search_path=pg_catalog" });
  try {
    await client.connect();
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [projectRef + ":account-access"]);
    const tables = await client.query("select tablename from pg_tables where schemaname='transport' order by tablename");
    if (!tables.rows.every(row => /^[a-z_]+$/.test(row.tablename))) throw Error("Unexpected table name.");
    const fingerprintSql = tables.rows.map(row =>
      "select '" + row.tablename + "' as name,count(*)::int as rows," +
      "md5(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text) as fingerprint " +
      "from transport." + row.tablename + " t").join(" union all ");
    const before = await client.query(fingerprintSql);
    const sql = fs.readFileSync(path.join(__dirname, name), "utf8");
    const hash = createHash("sha256").update(sql).digest("hex");
    const prior = await client.query("select sha256 from migration_control.schema_versions where name=$1", [name]);
    if (prior.rows.length) {
      if (prior.rows[0].sha256 !== hash) throw Error("Student SQL version changed.");
    } else {
      await client.query(sql.replace(/^begin;$/m, "").replace(/commit;\s*$/, ""));
      await client.query("insert into migration_control.schema_versions(name,sha256) values($1,$2)", [name,hash]);
    }
    const after = await client.query(fingerprintSql);
    if (JSON.stringify(before.rows) !== JSON.stringify(after.rows)) throw Error("Source table contents changed.");
    const role = await client.query("select rolcanlogin,rolsuper,rolbypassrls from pg_roles where rolname=$1",[specification.role]);
    if (role.rows.length !== 1 || Object.values(role.rows[0]).some(Boolean)) throw Error("Unexpected repository role privileges.");
    await client.query("commit");
    const report = { projectRef, file:name, applied:!prior.rows.length, transportTables:tables.rows.length,
      tableContentsUnchanged:true, tlsVerified:client.connection.stream.authorized };
    fs.writeFileSync(path.join(__dirname,specification.report),JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
  } catch(error) {
    await client.query("rollback").catch(()=>{});
    console.error("Reviewed SQL rolled back (" + (/^[A-Z0-9_]+$/.test(error.code||"") ? error.code : "CHECK_FAILED") + ").");
    if (/^(permission denied|must be|only roles)/i.test(error.message||"")) console.error(error.message);
    process.exitCode=1;
  } finally { await client.end().catch(()=>{}); }
}
if (require.main === module) applyReviewedSql().catch(()=>{
  console.error("Student migration configuration rejected.");process.exitCode=1;
});
module.exports = { applyReviewedSql };
