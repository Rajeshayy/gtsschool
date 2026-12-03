"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { checksum } = require("./import-row-verification.cjs");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");
const { makePlan, applyApprovedPlan } = require("./demo-import.cjs");
const projectRef = "loepvqirejlkgsewzzkx";
const sha = checksum;

function currentPlan() {
  const plan = makePlan(undefined, projectRef);
  for (const row of plan.rows) {
    row.columns.source_classification = "demo";
    row.digest = sha([row.target, row.columns]);
  }
  plan.planSha256 = sha({
    projectRef, sourceSha256: plan.sourceSha256, rows: plan.rows, report: plan.report,
  });
  return plan;
}

async function main() {
  const plan = currentPlan();
  if (process.argv[2] === "--dry-run" && process.argv.length === 3) {
    console.log(JSON.stringify({ projectRef, sourceSha256: plan.sourceSha256, planSha256: plan.planSha256,
      candidateInserts: plan.rows.length, summary: plan.summary, classification: "demo" }, null, 2));
    return;
  }
  if (process.argv[2] !== "--apply" || process.argv.length !== 4) {
    throw Error("Use --dry-run or --apply <separately-approved-plan-file>.");
  }
  const approval = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  if (approval.action !== "IMPORT DEMO DATA" || approval.projectRef !== projectRef ||
      approval.planSha256 !== plan.planSha256 || approval.sourceSha256 !== plan.sourceSha256) {
    throw Error("Explicit approval must match the current classified plan.");
  }
  loadEnvConfig(path.resolve(__dirname, "../.."), false, { info() {}, error() {} });
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") throw Error("Wrong endpoint.");
  const client = new Client({ ...options, options: "-c search_path=pg_catalog" });
  try {
    await client.connect();
    const result = await applyApprovedPlan(client, plan, approval);
    const log = { projectRef, ...result, planSha256: plan.planSha256,
      excluded: plan.summary, completedAt: new Date().toISOString() };
    fs.writeFileSync(path.join(__dirname, "CURRENT-IMPORT-RESULT.json"), JSON.stringify(log, null, 2));
    console.log(JSON.stringify(log));
  } finally { await client.end().catch(() => {}); }
}
if (require.main === module) main().catch(error => {
  if (error.conflict) console.error(JSON.stringify({ status: "rolled_back", conflict: error.conflict }));
  console.error("Current-project import stopped (" +
    (/^[A-Z0-9_]+$/.test(error.code || "") ? error.code : "APPROVAL_OR_VALIDATION_REQUIRED") + ").");
  process.exitCode = 1;
});
module.exports = { currentPlan };
