"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { checksum, canonicalSerialize } = require("./import-row-verification.cjs");
const { applyApprovedPlan } = require("./demo-import.cjs");
const packageDir = path.resolve(process.argv[2]);
const { PGlite } = require(packageDir);
const { btree_gist } = require(path.join(packageDir, "dist/contrib/btree_gist.cjs"));
const projectRef = "loepvqirejlkgsewzzkx";

function fixture() {
  const details = { dataClassification: "demo", nested: { a: 1, b: [null, "", true] } };
  const rows = [
    ["schools", { id: "isolated-school", name: "Isolated fixture", start_time: "08:00", details }],
    ["routes", { school_id: "isolated-school", id: "route", route_no: 1, name: "Fixture route", active: true, details }],
    ["vehicles", { school_id: "isolated-school", id: "vehicle", registration: "QA-ONLY", active: true, details }],
    ["drivers", { school_id: "isolated-school", id: "driver", name: "Fixture driver", active: true, details }],
    ["students", { school_id: "isolated-school", id: "student", name: "Fixture student", route_id: "route", admission_number: null, active: true, details }],
    ["route_pickup_points", { school_id: "isolated-school", id: "pickup", route_id: "route", name: "Fixture pickup", schematic_position: 0.5, details }],
    ["transport_schedules", { school_id: "isolated-school", id: "schedule", route_id: "route", vehicle_id: "vehicle", shift: "AM", active: true, departure_time: "08:00", created_at: "2026-12-02T01:02:03.123456Z", details }],
    ["trips", { school_id: "isolated-school", id: "trip", route_id: "route", vehicle_id: "vehicle", service_date: "2026-12-02", shift: "AM", status: "Completed", actual_arrival_time: "09:00", started_at: "2026-12-02T01:02:03.123456Z", details }],
    ["trip_student_logs", { school_id: "isolated-school", trip_id: "trip", student_id: "student", status: "boarded", boarded_at: "2026-12-02T01:02:03.123456Z", details }],
  ].map(([target, columns], index) => {
    columns.source_classification = "demo";
    return { target, columns, sourcePath: "isolated[" + index + "]", digest: checksum([target, columns]) };
  });
  const plan = { projectRef, sourceSha256: "f".repeat(64), rows, report: [] };
  return { ...plan, planSha256: checksum(plan) };
}

async function run() {
  const db = new PGlite({ extensions: { btree_gist } });
  let checks = 0;
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create role authenticator; create schema extensions;");
    await db.exec(fs.readFileSync(path.join(__dirname, "009_loepvqirejlkgsewzzkx_phase1.sql"), "utf8"));
    const plan = fixture();
    const approval = { ...plan, action: "IMPORT DEMO DATA" };
    assert.equal(checksum({ a: 1, b: 2 }), checksum({ b: 2, a: 1 }));
    assert.notEqual(checksum(null), checksum(""));
    assert.notEqual(checksum([1, 2]), checksum([2, 1]));
    assert.throws(() => canonicalSerialize({ missing: undefined }));
    const first = await applyApprovedPlan(db, plan, approval);
    assert.equal(first.imported, plan.rows.length);
    const second = await applyApprovedPlan(db, plan, approval);
    assert.equal(second.reused, plan.rows.length);
    assert.equal(second.imported, 0);

    // Nest the actual importer transaction inside an outer fixture transaction.
    // Its rollback uses a savepoint. The outer rollback restores every simulated edit.
    const nested = { query: (sql, values) => {
      if (sql === "begin") return db.query("savepoint importer_check");
      if (sql === "commit") return db.query("release savepoint importer_check");
      if (sql === "rollback") return db.query("rollback to savepoint importer_check");
      return db.query(sql, values);
    } };
    async function modified(sql, table, field) {
      await db.query("begin");
      try {
        await db.query(sql);
        await assert.rejects(applyApprovedPlan(nested, plan, approval), error =>
          error.code === "IMPORT_CONFLICT" && error.conflict.table === "transport." + table &&
          error.conflict.fields.includes(field) && !!error.conflict.recordId);
        checks++;
      } finally { await db.query("rollback"); }
      assert.equal((await applyApprovedPlan(db, plan, approval)).reused, plan.rows.length);
    }
    await modified("update transport.schools set name='Edited'", "schools", "name");
    await modified("update transport.schools set start_time='08:01'", "schools", "start_time");
    await modified("update transport.schools set service_timezone='UTC'", "schools", "service_timezone");
    await modified("update transport.schools set source_classification='actual'", "schools", "source_classification");
    await modified("update transport.schools set details=jsonb_set(details,'{nested,a}','2')", "schools", "details");
    await modified("update transport.schools set details=details-'nested'", "schools", "details");
    await modified("update transport.students set route_id=null", "students", "route_id");
    await modified("update transport.students set admission_number=''", "students", "admission_number");
    await modified("update transport.students set id='changed-id'", "students", "id");
    await modified("update transport.transport_schedules set created_at=created_at+interval '1 microsecond'", "transport_schedules", "created_at");
    await modified("update transport.trips set actual_arrival_time='09:01'", "trips", "actual_arrival_time");
    await modified("update transport.trips set service_date='2026-12-01'", "trips", "service_date");
    await modified("update transport.route_pickup_points set schematic_position=0.50000000000000000000000000001", "route_pickup_points", "schematic_position");
    await modified("update transport.vehicles set status='Edited'", "vehicles", "status");
    await modified("update transport.schools set details=jsonb_set(details,'{dataClassification}','\"actual\"')", "schools", "details");
    await modified("update migration_review.migration_source_rows set target_table='students' where source_path='isolated[0]'", "schools", "_ledger.target_table");
    await modified("update migration_review.migration_source_rows set target_id='{}' where source_path='isolated[0]'", "schools", "_ledger.target_id");
    await modified("update migration_review.migration_source_rows set row_sha256=repeat('0',64) where source_path='isolated[0]'", "schools", "_ledger.row_sha256");
    await modified("update migration_review.migration_source_rows set disposition='quarantined' where source_path='isolated[0]'", "schools", "_ledger.disposition");

    await db.query("begin");
    try {
      await db.query("update transport.schools set details=$1", [
        JSON.stringify({ nested: { b: [null, "", true], a: 1 }, dataClassification: "demo" }),
      ]);
      await db.query("update transport.route_pickup_points set schematic_position=0.500000");
      await db.query("update transport.transport_schedules set created_at='2026-12-02T06:32:03.123456+05:30'");
      assert.equal((await applyApprovedPlan(nested, plan, approval)).reused, plan.rows.length);
    } finally { await db.query("rollback"); }

    const next = fixture();
    next.sourceSha256 = "e".repeat(64);
    const earlier = structuredClone(next.rows[0]);
    earlier.sourcePath = "isolated-new";
    earlier.columns.id = "must-roll-back";
    earlier.digest = checksum([earlier.target, earlier.columns]);
    next.rows.unshift(earlier);
    next.planSha256 = checksum({ projectRef, sourceSha256: next.sourceSha256, rows: next.rows, report: next.report });
    await assert.rejects(applyApprovedPlan(db, next, { ...next, action: "IMPORT DEMO DATA" }),
      error => error.code === "IMPORT_CONFLICT" && error.conflict.fields.includes("_ledger.missing"));
    assert.equal((await db.query("select count(*)::int as n from migration_review.migration_runs")).rows[0].n, 1);
    assert.equal((await db.query("select count(*)::int as n from transport.schools where id='must-roll-back'")).rows[0].n, 0);
    const vehicle = structuredClone(plan.rows.find(row => row.target === "vehicles"));
    vehicle.columns.id = "different-vehicle";
    vehicle.columns.registration = " qa-only ";
    vehicle.digest = checksum([vehicle.target, vehicle.columns]);
    const uniquePlan = { projectRef, sourceSha256: "d".repeat(64), rows: [vehicle], report: [] };
    uniquePlan.planSha256 = checksum(uniquePlan);
    await assert.rejects(applyApprovedPlan(db, uniquePlan, { ...uniquePlan, action: "IMPORT DEMO DATA" }),
      error => error.code === "IMPORT_CONFLICT" &&
        error.conflict.fields.includes("registration") && error.conflict.fields.includes("school_id"));
    assert.equal((await db.query("select count(*)::int as n from migration_review.migration_runs")).rows[0].n, 1);
    assert.equal((await applyApprovedPlan(db, plan, approval)).reused, plan.rows.length);
    console.log(JSON.stringify({
      isolatedFixtureRows: plan.rows.length, sourceRowsImported: 0, hostedConnections: 0,
      modifiedFieldAndLedgerCases: checks, matchingReruns: "passed", semanticEquivalence: "passed",
      unledgeredIdentityRollback: "passed", sourceDataUsedAsFixtures: false,
      expressionUniqueIndexRollback: "passed",
    }, null, 2));
  } finally { await db.close(); }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
