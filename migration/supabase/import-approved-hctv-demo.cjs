"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");
const { makePlan, applyApprovedPlan } = require("./demo-import.cjs");

const projectRef = "hctvyzcofdjkevrtdpqg";
const approval = {
  projectRef,
  action: "IMPORT DEMO DATA",
  planSha256: "a9742d339a92bd1641e05357f3a89c565271e3d5f06b0e5dfbfb62b8880a996e",
  sourceSha256: "e271c222ad50b16147c48bf80896f15c5f3c17358a475100bc4a6cc5110e2629",
};

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--apply") {
    throw Error("Use --apply to run the explicitly approved import.");
  }
  const plan = makePlan(undefined, projectRef);
  if (plan.rows.length !== 537 || plan.planSha256 !== approval.planSha256 ||
      plan.sourceSha256 !== approval.sourceSha256) {
    throw Error("The source snapshot differs from the approved 537-row plan.");
  }
  loadEnvConfig(path.resolve(__dirname, "../.."), false, { info() {}, error() {} });
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") {
    throw Error("The approved import requires the exact direct PostgreSQL endpoint.");
  }
  const client = new Client({ ...options, options: "-c search_path=pg_catalog", application_name: "premia-approved-demo-import" });
  try {
    await client.connect();
    const result = await client.query(
      "select count(*)::int as total, bool_and(c.relrowsecurity and c.relforcerowsecurity " +
      "and not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') " +
      "and not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) as private " +
      "from pg_class c join pg_namespace n on n.oid=c.relnamespace " +
      "where n.nspname in ('transport','transport_credentials','migration_review') and c.relkind='r'"
    );
    if (result.rows[0].total !== 55 || result.rows[0].private !== true) {
      throw Error("Hosted schema preflight failed. Expected 55 private tables with forced RLS.");
    }
    console.log(JSON.stringify({ projectRef, ...await applyApprovedPlan(client, plan, approval) }));
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch(error => {
  const code = typeof error.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : null;
  const message = error.message.startsWith("Import rolled back at ") || !code ? error.message : "Database operation failed.";
  console.error(code ? message + " (" + code + ")" : message);
  process.exitCode = 1;
});
