"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");
const projectRef = "loepvqirejlkgsewzzkx";

function passwordUtilities(root) {
  const exports = {};
  const source = fs.readFileSync(path.join(root, "lib/auth/password.ts"), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  new Function("require", "exports", compiled)(require, exports);
  return exports;
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--create-approved-admin") {
    throw Error("Use --create-approved-admin only for the explicitly approved bootstrap.");
  }
  const root = path.resolve(__dirname, "../..");
  loadEnvConfig(root, false, { info() {}, error() {} });
  for (const key of ["PREMIA_BOOTSTRAP_ADMIN_EMAIL", "PREMIA_BOOTSTRAP_ADMIN_FULL_NAME", "PREMIA_BOOTSTRAP_ADMIN_PASSWORD"]) {
    if (!process.env[key]?.trim()) {
      console.error("Missing local setting " + key + ".");
      process.exitCode = 1;
      return;
    }
  }
  const email = process.env.PREMIA_BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase();
  const fullName = process.env.PREMIA_BOOTSTRAP_ADMIN_FULL_NAME.trim();
  const password = process.env.PREMIA_BOOTSTRAP_ADMIN_PASSWORD;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 2 ||
      password.length < 14 || /(?:fixture|password123|placeholder|change.?me)/i.test(password)) {
    throw Error("Bootstrap identity or new password does not meet validation.");
  }
  const { hashPassword } = passwordUtilities(root);
  const hash = hashPassword(password);
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") throw Error("Wrong project.");
  const client = new Client({ ...options, options: "-c search_path=pg_catalog" });
  try {
    await client.connect();
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [projectRef + ":approved-bootstrap"]);
    const accounts = await client.query("select count(*)::int as count from transport.app_users");
    if (accounts.rows[0].count !== 0) throw Error("Existing accounts require review. Nothing overwritten.");
    const schools = await client.query("select id from transport.schools");
    if (schools.rows.length !== 1) throw Error("An unambiguous approved school is required.");
    const id = process.env.PREMIA_BOOTSTRAP_ADMIN_ID?.trim() || randomUUID();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw Error("Invalid approved account ID.");
    const school = schools.rows[0].id;
    await client.query(
      "insert into transport.app_users(school_id,id,email,full_name,role,active,created_at,updated_at,source_classification,details) " +
      "values($1,$2,$3,$4,'admin',true,now(),now(),'actual',$5::jsonb)",
      [school, id, email, fullName, JSON.stringify({ accountOrigin: "explicitly_approved_bootstrap" })],
    );
    await client.query("insert into transport_credentials.app_user_credentials(school_id,user_id,scrypt_hash,updated_at) values($1,$2,$3,now())",
      [school, id, hash]);
    await client.query("insert into transport.activities(school_id,id,created_at,activity_type,source_classification,details) values($1,$2,now(),'user_registered','actual',$3::jsonb)",
      [school, randomUUID(), JSON.stringify({ title: "Approved Super Admin created", actor: fullName })]);
    await client.query("insert into transport.notifications(school_id,id,created_at,category,is_read,source_classification,details) values($1,$2,now(),'registration',false,'actual',$3::jsonb)",
      [school, randomUUID(), JSON.stringify({ title: "Approved Super Admin account created", message: "The approved bootstrap account is available for integration testing." })]);
    await client.query("set constraints all immediate");
    await client.query("commit");
    console.log(JSON.stringify({ projectRef, approvedAccountsCreated: 1, passwordHashFormat: "scrypt",
      originalDemoRowsModified: 0, authModeChanged: false }));
  } catch {
    await client.query("rollback").catch(()=>{});
    console.error("Approved bootstrap stopped or rolled back. No existing account was overwritten.");
    process.exitCode = 1;
  } finally { await client.end().catch(()=>{}); }
}
main().catch(()=>{console.error("Approved bootstrap configuration rejected.");process.exitCode=1;});
