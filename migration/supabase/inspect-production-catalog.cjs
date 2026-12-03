"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { X509Certificate } = require("node:crypto");
const { checkServerIdentity } = require("node:tls");
const { loadEnvConfig } = require("@next/env");
const { Client } = require("pg");

const defaultProjectRef = "yaoybwmxtkafojyxqlrz";
const allowedProjectRefs = new Set([defaultProjectRef, "hctvyzcofdjkevrtdpqg", "loepvqirejlkgsewzzkx"]);

function catalogOptions(env, readFile = fs.readFileSync, projectRef = defaultProjectRef) {
  if (!allowedProjectRefs.has(projectRef)) throw Error("Project is outside the catalog inspection allowlist.");
  const publicUrl = "https://" + projectRef + ".supabase.co";
  const directHost = "db." + projectRef + ".supabase.co";
  if (env.NEXT_PUBLIC_SUPABASE_URL !== publicUrl) {
    throw Error("NEXT_PUBLIC_SUPABASE_URL does not match the approved production project.");
  }
  for (const key of ["SUPABASE_MIGRATION_DATABASE_URL", "SUPABASE_MIGRATION_DB_CA_FILE"]) {
    if (!env[key]?.trim()) throw Error("Missing " + key + ".");
  }

  let url, user, password;
  try {
    url = new URL(env.SUPABASE_MIGRATION_DATABASE_URL);
    user = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
  } catch {
    throw Error("The PostgreSQL connection string is malformed.");
  }
  const host = url.hostname;
  const direct = host === directHost && /^[a-z][a-z0-9_]*$/.test(user);
  const pooler = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(host) &&
    host === env.SUPABASE_MIGRATION_DB_POOLER_HOST &&
    user.endsWith("." + projectRef) && /^[a-z][a-z0-9_]*$/.test(user.slice(0, -projectRef.length - 1));
  const options = [...url.searchParams];
  if (url.protocol !== "postgresql:" || (!direct && !pooler) || (url.port || "5432") !== "5432" ||
      url.pathname !== "/postgres" || url.hash || !password || /[\u0000-\u001f\u007f]/.test(password) ||
      options.length !== 1 || options[0][0] !== "sslmode" || options[0][1] !== "verify-full") {
    throw Error("Use the exact project direct or session pooler endpoint on port 5432, with sslmode=verify-full.");
  }

  let ca;
  try {
    ca = readFile(env.SUPABASE_MIGRATION_DB_CA_FILE, "utf8");
    if ((ca.match(/-----BEGIN CERTIFICATE-----/g) ?? []).length !== 1 || !new X509Certificate(ca).ca) throw Error();
  } catch {
    throw Error("SUPABASE_MIGRATION_DB_CA_FILE must point to the trusted project CA PEM certificate.");
  }

  return {
    host, port: 5432, database: "postgres", user, password,
    ssl: { ca, rejectUnauthorized: true, servername: host, minVersion: "TLSv1.2",
      checkServerIdentity: (_, certificate) => checkServerIdentity(host, certificate) },
    options: "-c default_transaction_read_only=on",
    application_name: "premia-readonly-catalog",
    connectionTimeoutMillis: 8000, statement_timeout: 10000, query_timeout: 12000,
  };
}

async function inspect() {
  const root = path.resolve(__dirname, "../..");
  loadEnvConfig(root, false, { info() {}, error() {} });
  const projectRef = process.argv[2] ?? defaultProjectRef;
  // Config validation completes before the driver can open a socket.
  let options;
  try { options = catalogOptions(process.env, fs.readFileSync, projectRef); }
  catch (error) { console.error(error.message); process.exitCode = 1; return; }
  const client = new Client(options);
  try {
    await client.connect();
    const script = fs.readFileSync(path.join(__dirname, "000_inspect_production_catalog.sql"), "utf8");
    const result = await client.query(script);
    console.log(JSON.stringify({
      projectRef, mode: "read-only PostgreSQL catalog",
      resultSets: (Array.isArray(result) ? result : [result])
        .filter(entry => entry.command === "SELECT").map(entry => entry.rows),
    }, null, 2));
  } catch (error) {
    const code = typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "UNKNOWN";
    console.error("Read-only catalog inspection failed (" + code + "). Check network access, CA and database login.");
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

if (require.main === module) void inspect();
module.exports = { catalogOptions };
