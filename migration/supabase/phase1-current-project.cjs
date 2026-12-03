"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");
const projectRef = "loepvqirejlkgsewzzkx";
const file = "009_loepvqirejlkgsewzzkx_phase1.sql";

async function main() {
  const mode = process.argv[2];
  if (!["--apply-schema", "--verify"].includes(mode)) throw Error("Use --apply-schema or --verify.");
  loadEnvConfig(path.resolve(__dirname, "../.."), false, { info() {}, error() {} });
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") throw Error("Exact current direct endpoint required.");
  const sql = fs.readFileSync(path.join(__dirname, file), "utf8");
  const digest = createHash("sha256").update(sql).digest("hex");
  const client = new Client({ ...options, options: mode === "--verify" ? options.options : "-c search_path=pg_catalog" });
  try {
    await client.connect();
    if (mode === "--apply-schema") {
      await client.query("begin");
      await client.query("select pg_advisory_xact_lock(hashtext($1))", [projectRef + ":phase1"]);
      const ledger = await client.query("select to_regclass('migration_control.schema_versions') as relation");
      let applied = false;
      if (ledger.rows[0].relation) {
        const prior = await client.query("select sha256 from migration_control.schema_versions where name=$1", [file]);
        if (!prior.rows.length || prior.rows[0].sha256 !== digest) throw Error("Schema ledger mismatch. Manual review required.");
        applied = true;
      }
      if (!applied) {
        const collision = await client.query("select nspname from pg_namespace where nspname in ('transport','transport_credentials','migration_review','migration_control')");
        if (collision.rows.length) throw Error("Existing target schemas require reconciliation.");
        await client.query("create schema migration_control; revoke all on schema migration_control from public, anon, authenticated, service_role; create table migration_control.schema_versions(name text primary key, sha256 text not null, applied_at timestamptz not null default now()); alter table migration_control.schema_versions enable row level security; alter table migration_control.schema_versions force row level security;");
        await client.query(sql.replace(/^begin;$/m, "").replace(/commit;\s*$/, ""));
        await client.query("insert into migration_control.schema_versions(name,sha256) values($1,$2)", [file, digest]);
        // Preserve the project's existing API exposure list.
        const settings = await client.query("select unnest(setconfig) as setting from pg_db_role_setting where setrole=(select oid from pg_roles where rolname='authenticator') and setdatabase=0");
        const configured = settings.rows.find(row => row.setting.startsWith("pgrst.db_schemas="));
        const schemas = (configured ? configured.setting.slice("pgrst.db_schemas=".length) : "public,graphql_public").split(",").map(s => s.trim()).filter(Boolean);
        if (!schemas.includes("transport")) schemas.push("transport");
        if (!schemas.every(s => /^[a-z_][a-z0-9_]*$/.test(s))) throw Error("Unexpected API schema list.");
        await client.query("alter role authenticator set pgrst.db_schemas = '" + schemas.join(", ") + "'");
        await client.query("notify pgrst, 'reload config'; notify pgrst, 'reload schema'");
      }
      await client.query("commit");
      console.log(JSON.stringify({ schemaApplied: !applied, reused: applied, projectRef }));
    }
    await client.query("begin read only");
    const tables = await client.query("select n.nspname as schema,c.relname as name,c.relrowsecurity as rls,c.relforcerowsecurity as forced_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('transport','transport_credentials','migration_review') and c.relkind='r' order by 1,2");
    const counts = [];
    for (const table of tables.rows) {
      if (!/^[a-z_]+$/.test(table.schema) || !/^[a-z_]+$/.test(table.name)) throw Error("Unexpected catalog identifier.");
      const result = await client.query('select count(*)::int as count from "' + table.schema + '"."' + table.name + '"');
      counts.push({ ...table, records: result.rows[0].count });
    }
    const constraints = await client.query("select contype,count(*)::int as count,bool_and(convalidated) as validated from pg_constraint where connamespace in (select oid from pg_namespace where nspname in ('transport','transport_credentials','migration_review')) group by contype order by contype");
    await client.query("rollback");
    const report = { projectRef, tlsVerified: client.connection.stream.authorized === true, tables: counts, constraints: constraints.rows };
    fs.writeFileSync(path.join(__dirname, "PHASE1-HOSTED-VERIFICATION.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ tables: counts.length, records: counts.reduce((n,t) => n+t.records,0), allForcedRls: counts.every(t=>t.rls && t.forced_rls), constraints: constraints.rows }));
  } catch (error) {
    await client.query("rollback").catch(() => {});
    console.error("Phase 1 failed (" + (/^[A-Z0-9_]+$/.test(error.code || "") ? error.code : "REVIEW_REQUIRED") + ").");
    process.exitCode = 1;
  } finally { await client.end().catch(() => {}); }
}
main().catch(() => { console.error("Phase 1 configuration rejected."); process.exitCode = 1; });
