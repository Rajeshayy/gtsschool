"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Client } = require("pg");
const { loadEnvConfig } = require("@next/env");
const { catalogOptions } = require("./inspect-production-catalog.cjs");
const { currentPlan } = require("./import-current-project.cjs");
const { canonicalSerialize, identifier, tableColumns, verifyStoredRow } = require("./import-row-verification.cjs");
const projectRef = "loepvqirejlkgsewzzkx";

async function main() {
  loadEnvConfig(path.resolve(__dirname, "../.."), false, { info() {}, error() {} });
  const options = catalogOptions(process.env, fs.readFileSync, projectRef);
  if (options.host !== "db." + projectRef + ".supabase.co") throw Error("Wrong project.");
  const plan = currentPlan();
  const approval = JSON.parse(fs.readFileSync(path.join(__dirname, "CURRENT-DEMO-APPROVAL.json"), "utf8"));
  if (approval.planSha256 !== plan.planSha256 || approval.sourceSha256 !== plan.sourceSha256 ||
      approval.projectRef !== projectRef || plan.rows.length !== 537) throw Error("Approval mismatch.");
  const client = new Client(options);
  try {
    await client.connect();
    await client.query("begin isolation level repeatable read read only");
    await client.query("set local timezone='UTC'");
    const tables = await client.query("select c.relname as name,c.relrowsecurity as rls,c.relforcerowsecurity as forced_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='transport' and c.relkind='r' order by c.relname");
    if (tables.rows.length !== 52 || !tables.rows.every(t=>t.rls && t.forced_rls)) throw Error("Table or RLS verification failed.");
    const counts = await client.query(tables.rows.map(t =>
      "select '" + t.name + "' as table_name,count(*)::int as total," +
      "count(*) filter(where source_classification='demo' and details->>'dataClassification'='demo')::int as demo " +
      "from transport." + identifier(t.name)).join(" union all "));
    const expected = new Map();
    for (const row of plan.rows) expected.set(row.target, (expected.get(row.target) || 0) + 1);
    for (const table of counts.rows) {
      if (table.total !== (expected.get(table.table_name) || 0) || table.demo !== table.total) {
        throw Error("Unexpected row count or classification in " + table.table_name);
      }
    }
    const runId = "demo-" + plan.planSha256;
    const runs = await client.query("select id,source_sha256,state from migration_review.migration_runs");
    if (runs.rows.length !== 1 || runs.rows[0].id !== runId || runs.rows[0].state !== "loaded" ||
        runs.rows[0].source_sha256 !== plan.sourceSha256) throw Error("Run ledger mismatch.");
    const entries = await client.query("select source_path,row_sha256,disposition,target_table,target_id from migration_review.migration_source_rows where run_id=$1", [runId]);
    if (entries.rows.length !== plan.rows.length) throw Error("Source ledger count mismatch.");
    const ledger = new Map(entries.rows.map(row=>[row.source_path,row]));
    // The shared comparator ends with a row lock for imports. Omit only that
    // clause here because this verification uses a database-enforced read-only snapshot.
    const readOnly = { query: (sql, values) => client.query(sql.replace(/ for update of actual$/, ""), values) };
    const metadata = new Map();
    for (const target of expected.keys()) metadata.set(target, await tableColumns(client, target));
    let verified = 0;
    for (const row of plan.rows) {
      const entry = ledger.get(row.sourcePath);
      const keyNames = row.target === "schools" ? ["id"] :
        row.target === "school_transport_settings" ? ["school_id"] :
        row.target === "trip_student_logs" ? ["school_id","trip_id","student_id"] : ["school_id","id"];
      const key = Object.fromEntries(keyNames.map(name=>[name,row.columns[name]]));
      const storedKey = entry && (typeof entry.target_id === "string" ? JSON.parse(entry.target_id) : entry.target_id);
      if (!entry || entry.disposition !== "loaded" || entry.target_table !== row.target ||
          entry.row_sha256 !== row.digest || canonicalSerialize(storedKey) !== canonicalSerialize(key)) {
        throw Error("Source ledger differs from approved plan.");
      }
      await verifyStoredRow(readOnly, row, key, metadata.get(row.target));
      verified++;
      if (verified % 100 === 0) console.log(JSON.stringify({ fullyVerifiedRows: verified }));
    }
    const foreignKeys = await client.query(
      "select co.conname,co.convalidated,n.nspname as child_schema,c.relname as child_table," +
      "pn.nspname as parent_schema,pc.relname as parent_table," +
      "array(select a.attname::text from unnest(co.conkey) with ordinality k(num,ord) join pg_attribute a on a.attrelid=c.oid and a.attnum=k.num order by k.ord) as child_columns," +
      "array(select a.attname::text from unnest(co.confkey) with ordinality k(num,ord) join pg_attribute a on a.attrelid=pc.oid and a.attnum=k.num order by k.ord) as parent_columns " +
      "from pg_constraint co join pg_class c on c.oid=co.conrelid join pg_namespace n on n.oid=c.relnamespace " +
      "join pg_class pc on pc.oid=co.confrelid join pg_namespace pn on pn.oid=pc.relnamespace " +
      "where co.contype='f' and n.nspname in ('transport','transport_credentials','migration_review')",
    );
    if (!foreignKeys.rows.every(fk=>fk.convalidated)) throw Error("Unvalidated foreign key.");
    const orphanQueries = foreignKeys.rows.map((fk, index) =>
      "select " + index + " as constraint_index,count(*)::int as orphans from " +
      identifier(fk.child_schema) + "." + identifier(fk.child_table) + " c where " +
      fk.child_columns.map(column=>"c." + identifier(column) + " is not null").join(" and ") +
      " and not exists(select 1 from " + identifier(fk.parent_schema) + "." + identifier(fk.parent_table) + " p where " +
      fk.child_columns.map((column,i)=>"p." + identifier(fk.parent_columns[i]) + "=c." + identifier(column)).join(" and ") + ")",
    );
    const orphans = await client.query(orphanQueries.join(" union all "));
    if (orphans.rows.some(row=>row.orphans)) throw Error("Foreign key orphan detected.");
    const privateCounts = await client.query("select (select count(*) from transport.app_users)::int as accounts,(select count(*) from transport_credentials.app_user_credentials)::int as credentials,(select count(*) from transport.document_objects)::int as private_documents");
    const mapping = JSON.parse(fs.readFileSync(path.join(__dirname, "PHASE1-MAPPING.json"), "utf8"));
    const root = path.resolve(__dirname, "../..");
    const manifest = JSON.parse(fs.readFileSync(path.join(root, mapping.backup, "manifest.json"), "utf8"));
    const unchanged = manifest.length === 7 && manifest.every(file =>
      createHash("sha256").update(fs.readFileSync(path.join(root, file.file))).digest("hex") === file.sha256);
    if (!unchanged) throw Error("Original source checksums changed.");
    await client.query("rollback");
    const report = {
      projectRef, sourceSha256: plan.sourceSha256, planSha256: plan.planSha256,
      tlsVerified: client.connection.stream.authorized, tableCount: tables.rows.length, allForcedRls: true,
      totalRows: verified, tableCounts: counts.rows, fullContentAndLedgerVerified: verified,
      foreignKeysChecked: foreignKeys.rows.length, foreignKeyOrphans: 0,
      excluded: { quarantined: plan.summary.quarantined, archiveOnly: plan.summary.archive_only },
      privateCounts: privateCounts.rows[0], originalFilesUnchanged: manifest.length,
    };
    fs.writeFileSync(path.join(__dirname, "CURRENT-DEMO-HOSTED-VERIFICATION.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ verifiedRows: verified, affectedTables: expected.size,
      foreignKeysChecked: foreignKeys.rows.length, orphans: 0, all52TablesHaveForcedRls: true, originalFilesUnchanged: manifest.length }));
  } catch (error) {
    await client.query("rollback").catch(()=>{});
    if (error.conflict) console.error(JSON.stringify(error.conflict));
    console.error("Hosted import verification failed (" + (/^[A-Z0-9_]+$/.test(error.code || "") ? error.code : "CHECK_FAILED") + ").");
    process.exitCode = 1;
  } finally { await client.end().catch(()=>{}); }
}
main().catch(()=>{console.error("Hosted verification configuration failed.");process.exitCode=1;});
