"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, createHash, X509Certificate } = require("node:crypto");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");
const projectRef = "loepvqirejlkgsewzzkx";

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--provision-runtime") {
    throw Error("Use --provision-runtime only after explicit credential provisioning approval.");
  }
  const root = path.resolve(__dirname, "../..");
  const envFile = path.join(root, ".env.local");
  const original = fs.readFileSync(envFile, "utf8");
  loadEnvConfig(root, false, { info() {}, error() {} });
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") throw Error("Wrong project.");
  const client = new Client({ ...options, options: "-c search_path=pg_catalog" });
  let committed = false;
  try {
    await client.connect();
    await client.query("begin");
    const role = await client.query("select rolcanlogin,rolsuper,rolbypassrls,rolcreaterole from pg_roles where rolname='premia_runtime'");
    if (role.rows.length !== 1 || Object.values(role.rows[0]).some(Boolean)) {
      throw Error("The runtime role must exist without login or administrative privileges.");
    }
    const password = randomBytes(32).toString("base64url");
    if (!/^[A-Za-z0-9_-]{43}$/.test(password)) throw Error("Unexpected generated credential format.");
    const url = new URL("postgresql://premia_runtime@db." + projectRef + ".supabase.co:5432/postgres?sslmode=verify-full");
    url.password = password;
    const caFile = process.env.SUPABASE_MIGRATION_DB_CA_FILE;
    const ca = fs.readFileSync(caFile, "utf8");
    const pin = createHash("sha256").update(new X509Certificate(ca).raw).digest("hex");
    const newline = original.includes("\r\n") ? "\r\n" : "\n";
    const retained = original.split(/\r?\n/).filter(line =>
      !/^\s*SUPABASE_RUNTIME_(DATABASE_URL|DB_CA_FILE|DB_CA_SHA256)\s*=/.test(line));
    const updated = retained.join(newline).replace(/\s*$/, "") + newline +
      "SUPABASE_RUNTIME_DATABASE_URL=" + url.toString() + newline +
      "SUPABASE_RUNTIME_DB_CA_FILE=" + JSON.stringify(caFile.replaceAll("\\", "/")) + newline +
      "SUPABASE_RUNTIME_DB_CA_SHA256=" + pin + newline;
    const backup = path.join(__dirname, "backups", "runtime-" + Date.now());
    fs.mkdirSync(backup, { recursive: true });
    fs.writeFileSync(path.join(backup, "env.before"), original, { flag: "wx", mode: 0o600 });
    const staged = path.join(backup, "env.after");
    fs.writeFileSync(staged, updated, { flag: "wx", mode: 0o600 });
    if (fs.readFileSync(envFile, "utf8") !== original) throw Error("Environment was edited concurrently.");
    await client.query("alter role premia_runtime login password '" + password + "'");
    await client.query("commit");
    committed = true;
    fs.renameSync(staged, envFile);
    const runtime = new Client({ ...options, user: "premia_runtime", password, options: "-c default_transaction_read_only=on" });
    try {
      await runtime.connect();
      const result = await runtime.query("select current_user as role,has_schema_privilege(current_user,'transport_credentials','USAGE') as credentials_readable");
      if (result.rows[0].role !== "premia_runtime" || result.rows[0].credentials_readable) throw Error("Runtime privilege check failed.");
      const empty = await runtime.query("select id from premia_auth.login_account($1)", ["nonexistent-runtime-probe@example.invalid"]);
      if (empty.rows.length) throw Error("Unexpected account probe result.");
      console.log(JSON.stringify({ projectRef, runtimeLoginVerified: true,
        tlsVerified: runtime.connection.stream.authorized, accountDataCreated: 0, authModeChanged: false }));
    } finally { await runtime.end().catch(()=>{}); }
  } catch {
    if (!committed) await client.query("rollback").catch(()=>{});
    console.error(committed ? "Runtime login was provisioned; environment or verification needs recovery from the ignored backup." :
      "Runtime login provisioning stopped before commit.");
    process.exitCode = 1;
  } finally { await client.end().catch(()=>{}); }
}
main().catch(()=>{console.error("Runtime provisioning configuration rejected.");process.exitCode=1;});
