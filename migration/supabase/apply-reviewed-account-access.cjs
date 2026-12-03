"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");

const projectRef = "loepvqirejlkgsewzzkx";
const files = [
  "006_auth_access_review.sql", "007_public_registration_review.sql",
  "008_managed_account_creation_review.sql", "010_account_management_review.sql",
];

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--apply") throw Error("Use --apply after explicit approval.");
  loadEnvConfig(path.resolve(__dirname, "../.."), false, { info() {}, error() {} });
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") throw Error("Wrong project.");
  const client = new Client({ ...options, options: "-c search_path=pg_catalog" });
  let stage = "connection";
  try {
    await client.connect();
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [projectRef + ":account-access"]);
    const applied = [];
    for (const file of files) {
      stage = file;
      const sql = fs.readFileSync(path.join(__dirname, file), "utf8");
      const hash = createHash("sha256").update(sql).digest("hex");
      const existing = await client.query("select sha256 from migration_control.schema_versions where name=$1", [file]);
      if (existing.rows.length) {
        if (existing.rows[0].sha256 !== hash) throw Error("Applied account SQL checksum mismatch.");
        continue;
      }
      await client.query(sql.replace(/^begin;$/m, "").replace(/commit;\s*$/, ""));
      await client.query("insert into migration_control.schema_versions(name,sha256) values($1,$2)", [file, hash]);
      applied.push(file);
    }
    const rows = await client.query("select (select count(*) from transport.app_users)::int as accounts,(select count(*) from transport_credentials.app_user_credentials)::int as credentials,(select count(*) from migration_review.migration_source_rows where disposition='loaded')::int as imported_ledger");
    if (rows.rows[0].accounts !== 0 || rows.rows[0].credentials !== 0 || rows.rows[0].imported_ledger !== 537) {
      throw Error("Unexpected account or source row count.");
    }
    const roles = await client.query("select rolname,rolcanlogin,rolsuper,rolbypassrls from pg_roles where rolname in ('premia_runtime','premia_auth_reader','premia_registration_writer','premia_managed_account_creator','premia_account_manager') order by rolname");
    if (roles.rows.length !== 5 || roles.rows.some(role =>
      role.rolsuper || role.rolbypassrls || (role.rolname !== "premia_runtime" && role.rolcanlogin))) {
      throw Error("Unexpected account role privileges.");
    }
    await client.query("commit");
    const report = { projectRef, applied, roles: roles.rows, counts: rows.rows[0], tlsVerified: client.connection.stream.authorized };
    fs.writeFileSync(path.join(__dirname, "ACCOUNT-ACCESS-HOSTED-RESULT.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } catch (error) {
    await client.query("rollback").catch(()=>{});
    console.error("Account-access migration rolled back (" +
      (/^[A-Z0-9_]+$/.test(error.code || "") ? error.code : "CHECK_FAILED") + ").");
    if (/^(permission denied|must be|only roles|only superusers)/i.test(error.message || "")) {
      console.error(JSON.stringify({ stage, permissionError: error.message.slice(0, 200), routine: error.routine, position: error.position }));
    }
    process.exitCode = 1;
  } finally { await client.end().catch(()=>{}); }
}
main().catch(()=>{console.error("Account-access configuration rejected.");process.exitCode=1;});
