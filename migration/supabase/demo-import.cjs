"use strict";

const { projectFields } = require("./field-map.cjs");
const { checksum, canonicalSerialize, conflict, tableColumns, verifyStoredRow, rejectUnledgeredRow } = require("./import-row-verification.cjs");

const tables = require("./schema-inventory.json").filter(table => table.startsWith("transport."));
const projectRef = "yaoybwmxtkafojyxqlrz";
const dryRunTargets = new Set([projectRef, "hctvyzcofdjkevrtdpqg", "loepvqirejlkgsewzzkx"]);
const sha = checksum;
const order = [
  "schools", "school_transport_settings", "routes", "vehicles", "drivers", "students", "transport_teachers",
  "route_stops", "route_pickup_points", "transport_schedules", "trips", "pre_trip_checks", "trip_student_logs",
  "legacy_attendance", "driver_attendance", "student_transport_states", "student_transport_events",
  "student_transport_periods", "route_assignment_history", "calendar_events", "fuel_logs", "maintenance_jobs",
  "activities", "notifications", "student_leaves", "notices", "complaints", "complaint_notes", "substitutes",
  "rfid_taps", "telemetry", "tracking_points", "alerts", "alert_notes", "daily_reports", "daily_report_rows",
  "pickup_drop_snapshots", "monthly_report_recipients", "monthly_report_deliveries", "repair_complaints",
  "vehicle_repairs", "driver_profiles", "vehicle_document_profiles",
];
const privateCollections = new Set([
  "users", "users.credentials", "users.externalProfile", "users.externalProfile.documents", "drivers.documents",
  "vehicleDocuments", "vehicleDocumentEvents", "vehicleDocumentReminders", "vehicleRepairs.bills",
  "storage.unlinked", "monthlyTransportMail",
]);
const informational = new Set([
  "SOURCE_RECORD_REQUIRES_OWNER_VERIFICATION", "DEMO_MARKER", "DEMO_LINK", "NO_ACTIVE_TRANSPORT_ASSIGNMENT",
  "LEGACY_MARK_NOT_LIVE_TRANSPORT_ATTENDANCE", "REVERSE_ONLY_BUS_ASSIGNMENT", "NO_VERIFIED_ROUTE_GEOMETRY",
]);

function classify(reason) {
  return /^(?:MISSING_FIELD:|INVALID_FIELD:|INVALID_|DUPLICATE_|UNMAPPED_SOURCE_FIELDS|UNDECLARED_FIELD_MAPPING|UNRESOLVED_|CROSS_SCHOOL_|UNSUPPORTED_ROLE|ACCOUNT_ROLE_MISMATCH)/.test(reason);
}

function makePlan(source = require("./dry-run.cjs"), target = projectRef) {
  if (!dryRunTargets.has(target)) throw Error("The requested project is outside the dry-run allowlist.");
  const primary = source.report.inputFiles.find(file => file.file === "data/premia.json");
  const school = source.records.find(row => row.collection === "school");
  if (!primary || !school?.value?.id) throw Error("Source school and snapshot checksum are required.");
  const settings = source.records.find(row => row.collection === "transportSettings");
  const historySince = source.records.find(row => row.collection === "operationsHistory.since");
  const records = new Map();
  for (const row of source.records) {
    const { collection, value, context, target, sourcePath } = row;
    const reasons = new Set(row.reasons);
    const reason = name => reasons.add(name);
    let disposition = "valid_demo";
    let columns;
    if (row.disposition === "archive_only") disposition = "archive_only";
    else if (privateCollections.has(collection)) {
      disposition = "quarantined";
      reason("PRIVATE_DATA_OR_ACCOUNT_REQUIRES_SEPARATE_APPROVAL");
    } else if ([...reasons].some(classify)) disposition = "invalid";
    else if ([...reasons].some(r => !informational.has(r))) disposition = "quarantined";
    else if (collection === "operationsHistory.since" && settings) {
      disposition = "embedded";
    } else if (!order.includes(target)) {
      disposition = "quarantined";
      reason("NO_APPROVED_TARGET_MAPPING");
    } else {
      const projected = projectFields(collection, value, { serviceDate: context.parent?.value?.date });
      if (projected.issues.length) {
        for (const issue of projected.issues) reason(issue);
        disposition = "invalid";
      } else {
        columns = { ...projected.values };
        if (target !== "schools") columns.school_id ??= school.value.id;
        if (!["schools","school_transport_settings","trip_student_logs"].includes(target)) {
          columns.id ??= "legacy-" + sha([primary.sha256, sourcePath]).slice(0, 32);
        }
        const parent = context.parent?.value;
        if (collection === "routes.stops" || collection === "routes.pickupPoints") {
          columns.route_id = parent?.id;
          if (collection === "routes.stops") columns.ordinal = Number(sourcePath.match(/\[(\d+)\]$/)?.[1]) + 1;
        } else if (collection === "trips.log") {
          columns.trip_id = parent?.id;
          columns.student_id = context.studentId;
        } else if (collection.startsWith("operationsHistory.students.")) {
          columns.student_id = row.references.find(ref => ref?.collection === "students")?.value?.id;
        } else if (collection === "operationsHistory.assignments") {
          columns.subject_route_id = value.routeId;
        } else if (collection === "reports.rows") {
          columns.report_id = parent?.id;
          columns.ordinal = Number(sourcePath.match(/\[(\d+)\]$/)?.[1]) + 1;
        } else if (collection === "alerts.notes") columns.alert_id = parent?.id;
        else if (collection === "complaints.notes") columns.complaint_id = parent?.id;
        else if (collection === "driverProfiles") columns.driver_id = row.references.find(ref => ref?.collection === "drivers")?.value?.id;
        else if (collection === "vehicleDocumentProfiles") columns.vehicle_id = row.references.find(ref => ref?.collection === "vehicles")?.value?.id;

        columns.details = { ...columns.details, dataClassification: "demo" };
        if (collection === "transportSettings" && historySince) columns.details.transport_history_since = historySince.value;
        if (target === "legacy_attendance") {
          columns.provenance = "demo_legacy_history";
          if (collection === "studentAttendance") columns.person_type = "student";
        }
        // Preserve source assignment hints without activating an inferred assignment.
        if (collection === "vehicles" || collection === "drivers") {
          for (const key of ["routeId","vehicleId","driverId"]) if (value[key]) columns.details["legacy_" + key] = value[key];
        }
        if (Object.values(columns).some(x => x === undefined || typeof x === "number" && !Number.isFinite(x))) {
          disposition = "invalid";
          reason("DERIVED_KEY_MISSING");
        }
      }
    }
    records.set(row, { sourcePath, target, disposition, reasons, columns });
  }

  // Propagate unresolved dependencies while keeping legitimate reciprocal
  // references to equally eligible entities intact.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [row, entry] of records) {
      if (!["valid_demo","embedded"].includes(entry.disposition)) continue;
      const dependencies = row === historySince && settings ? [settings] : row.references;
      if (dependencies.some(dep => dep && records.get(dep)?.disposition !== "valid_demo")) {
        entry.disposition = "quarantined";
        entry.reasons.add("DEPENDENCY_NOT_APPROVED");
        changed = true;
      }
    }
  }
  const rows = [...records.values()].filter(row => row.disposition === "valid_demo")
    .sort((a,b) => order.indexOf(a.target) - order.indexOf(b.target) || a.sourcePath.localeCompare(b.sourcePath))
    .map(({ sourcePath,target,columns }) => ({ sourcePath,target,columns,digest:sha([target,columns]) }));
  const report = [...records.values()].map(({ sourcePath,target,disposition,reasons }) => ({
    sourcePath,target,disposition:disposition === "embedded" ? "valid_demo" : disposition,
    ...(disposition === "embedded" ? { handling:"included in settings row" } : {}), reasons:[...reasons].sort(),
  }));
  const summary = { valid_demo:0, quarantined:0, archive_only:0, invalid:0 };
  for (const row of report) summary[row.disposition] = (summary[row.disposition] ?? 0) + 1;
  const plan = { projectRef:target, sourceSha256:primary.sha256, rows, report };
  return { ...plan, planSha256:sha(plan), summary };
}

const ident = name => {
  if (!/^[a-z][a-z0-9_]*$/.test(name)) throw Error("Invalid SQL identifier in the import mapping.");
  return '"' + name + '"';
};

function primaryKey(row) {
  if (row.target === "schools") return { id:row.columns.id };
  if (row.target === "school_transport_settings") return { school_id:row.columns.school_id };
  if (row.target === "trip_student_logs") return {
    school_id:row.columns.school_id, trip_id:row.columns.trip_id, student_id:row.columns.student_id,
  };
  return { school_id:row.columns.school_id, id:row.columns.id };
}

// Programmer API only. The CLI below cannot connect or apply a plan.
// A future, reviewed runner must independently verify the connected project,
// TLS socket, server identity marker and operator authorization before calling.
async function applyApprovedPlan(client, plan, approval) {
  const { projectRef: ref, sourceSha256, rows, report, planSha256 } = plan;
  if (!dryRunTargets.has(ref) || approval?.projectRef !== ref || approval.action !== "IMPORT DEMO DATA" ||
      approval.planSha256 !== planSha256 || approval.sourceSha256 !== sourceSha256 ||
      planSha256 !== sha({ projectRef:ref,sourceSha256,rows,report }) || !rows.length) throw Error("The exact demo import plan has not been approved.");
  const runId = "demo-" + planSha256;
  let sourcePath = "(run)";
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))",["premia-demo-import"]);
    await client.query("lock table migration_review.migration_runs, migration_review.migration_source_rows in share row exclusive mode");
    await client.query("set local timezone = 'UTC'");
    const metadata = new Map();
    for (const target of [...new Set(rows.map(row => row.target))].sort()) {
      if (!tables.includes("transport." + target) || !order.includes(target)) throw Error("Unapproved target table.");
      await client.query("lock table transport." + ident(target) + " in share row exclusive mode");
      metadata.set(target, await tableColumns(client, target));
    }
    await client.query("set constraints all deferred");
    const state = await client.query("select id,state from migration_review.migration_runs where source_sha256=$1 for update",[sourceSha256]);
    if (state.rows.length && (state.rows[0].id !== runId || !["approved","loaded"].includes(state.rows[0].state))) throw Error("A different run already uses this snapshot.");
    if (!state.rows.length) await client.query("insert into migration_review.migration_runs(id,source_sha256,state) values ($1,$2,'approved')",[runId,sourceSha256]);
    const existing = await client.query("select source_path,row_sha256,disposition,target_table,target_id from migration_review.migration_source_rows where run_id=$1 for update",[runId]);
    const ledger = new Map(existing.rows.map(row => [row.source_path,row]));
    const approvedPaths = new Set(rows.map(row => row.sourcePath));
    if (existing.rows.some(row => !approvedPaths.has(row.source_path))) throw Error("The import ledger contains unapproved source paths.");
    let imported = 0, reused = 0;
    for (let i = 0; i < rows.length; i += 50) {
      for (const row of rows.slice(i,i + 50)) {
        sourcePath = row.sourcePath;
        const table = "transport." + ident(row.target);
        if (!tables.includes("transport." + row.target) || !order.includes(row.target) ||
            row.columns.details?.dataClassification !== "demo" || sha([row.target,row.columns]) !== row.digest) {
          throw Error("Import mapping or classification changed.");
        }
        const key = primaryKey(row);
        const prior = ledger.get(row.sourcePath);
        if (prior) {
          let ledgerKey;
          try { ledgerKey = typeof prior.target_id === "string" ? JSON.parse(prior.target_id) : prior.target_id; }
          catch { throw conflict(row, key, ["_ledger.target_id"], "Invalid ledger identity."); }
          const ledgerFields = [];
          if (prior.disposition !== "loaded") ledgerFields.push("_ledger.disposition");
          if (prior.row_sha256 !== row.digest) ledgerFields.push("_ledger.row_sha256");
          if (prior.target_table !== row.target) ledgerFields.push("_ledger.target_table");
          if (canonicalSerialize(ledgerKey) !== canonicalSerialize(key)) ledgerFields.push("_ledger.target_id");
          if (ledgerFields.length) throw conflict(row, key, ledgerFields, "Ledger differs from the approved snapshot.");
          await verifyStoredRow(client, row, key, metadata.get(row.target));
          reused++;
          continue;
        }
        const columns = Object.keys(row.columns);
        const saved = await client.query("insert into " + table + " (" + columns.map(ident).join(",") +
          ") values (" + columns.map((_,j) => "$" + (j+1)).join(",") + ") on conflict do nothing returning 1",
          Object.values(row.columns).map(value => value && typeof value === "object" ? JSON.stringify(value) : value));
        if (!saved.rows.length) {
          await rejectUnledgeredRow(client, row, key, metadata.get(row.target));
        }
        await verifyStoredRow(client, row, key, metadata.get(row.target));
        await client.query("insert into migration_review.migration_source_rows(run_id,source_path,row_sha256,disposition,target_table,target_id) values ($1,$2,$3,'loaded',$4,$5)",
          [runId,row.sourcePath,row.digest,row.target,JSON.stringify(key)]);
        imported++;
      }
    }
    await client.query("set constraints all immediate");
    await client.query("update migration_review.migration_runs set state='loaded' where id=$1 and state='approved'",[runId]);
    await client.query("commit");
    return { imported,reused,runId };
  } catch (error) {
    await client.query("rollback").catch(() => {});
    const failure = Error("Import rolled back at " + sourcePath + ".");
    failure.code = typeof error.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) ? error.code : "REVIEW_REQUIRED";
    if (error.conflict) {
      failure.code = "IMPORT_CONFLICT";
      failure.conflict = error.conflict;
      failure.message += " " + error.message;
    }
    throw failure;
  }
}

if (require.main === module) {
  const [mode, flag, target, ...extra] = process.argv.slice(2);
  if (mode !== "--dry-run" || (flag !== undefined && (flag !== "--project-ref" || !dryRunTargets.has(target))) || extra.length) {
    console.error("Usage: node migration/supabase/demo-import.cjs --dry-run [--project-ref <allowlisted-project>]");
    process.exitCode = 1;
  } else {
    const plan = makePlan(undefined, target);
    const { rows, ...redacted } = plan;
    console.log(JSON.stringify({ mode:"dry-run", candidateInsertCount:rows.length, ...redacted },null,2));
  }
}
module.exports = { makePlan, applyApprovedPlan };
