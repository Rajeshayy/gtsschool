
"use strict";

const fs = require("node:fs");
const { projectFields, specification } = require("./field-map.cjs");
const path = require("node:path");
const { createHash, scryptSync, timingSafeEqual } = require("node:crypto");

const root = path.resolve(__dirname, "../..");
const dataDir = path.join(root, "data");
const sha256 = value => createHash("sha256").update(value).digest("hex");
const checkedFiles = [
  "data/premia.json", "data/analysis-seed-summary.json",
  "data/backups/before-analysis-1794679585248.json",
  "../premia-backup-before-database-migration.json",
  "../portal-cleanup-checkpoint-20261201-112428.json",
];
const buckets = ["driver-documents", "external-transport-documents", "vehicle-documents", "vehicle-repair-bills"];
const locations = Object.fromEntries(buckets.map(bucket => {
  const dir = path.join(dataDir, bucket);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : [];
  if (fs.existsSync(dir) && fs.lstatSync(dir).isSymbolicLink()) throw Error("Linked private document directories are not permitted.");
  if (names.some(entry => !entry.isFile() || entry.isSymbolicLink())) throw Error("Unexpected object in private document directory.");
  return [bucket, names.map(entry => entry.name).sort()];
}));
const filesBefore = new Map(checkedFiles.filter(file => fs.existsSync(path.join(root, file)))
  .map(file => [file, fs.readFileSync(path.join(root, file))]));
const source = filesBefore.get("data/premia.json");
if (!source) throw Error("Missing primary database.");
let db;
try { db = JSON.parse(source.toString("utf8")); } catch { throw Error("The primary JSON is malformed."); }
const empty = value => value === undefined || value === null || value === "";
const date = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = new Date(value + "T00:00:00Z");
  return Number.isFinite(t.valueOf()) && t.toISOString().slice(0, 10) === value;
};
const roles = new Set(["admin", "transport_admin", "transport_supervisor", "ops", "driver", "parent"]);
const referenceKeys = {
  routeId: "routes", subjectRouteId: "routes", originalRouteId: "routes", vehicleId: "vehicles",
  originalVehicleId: "vehicles", substituteVehicleId: "vehicles", driverId: "drivers",
  originalDriverId: "drivers", substituteDriverId: "drivers", userId: "users", parentUserId: "users",
  driverUserId: "users", raisedByUserId: "users", studentId: "students", tripId: "trips",
  trip_id: "trips", route_id: "routes", student_id: "students", transportRouteId: "routes", documentId: "vehicleDocuments",
};
const targets = {
  school: "schools", transportSettings: "school_transport_settings", users: "app_users",
  vehicles: "vehicles", drivers: "drivers", routes: "routes", students: "students", teachers: "transport_teachers",
  schedules: "transport_schedules", trips: "trips", checks: "pre_trip_checks", leaves: "student_leaves",
  calendar: "calendar_events", notices: "notices", complaints: "complaints", fuel: "fuel_logs",
  jobs: "maintenance_jobs", taps: "rfid_taps", telemetry: "telemetry", substitutes: "substitutes",
  trackingLogs: "tracking_points", reports: "daily_reports", alerts: "alerts", pickupDrop: "pickup_drop_snapshots",
  activities: "activities", notifications: "notifications", attendance: "legacy_attendance",
  driverAttendance: "driver_attendance", studentAttendance: "legacy_attendance", teacherAttendance: "teacher_transport_attendance",
  driverProfiles: "driver_profiles", vehicleDocumentProfiles: "vehicle_document_profiles", vehicleDocuments: "vehicle_documents",
  vehicleDocumentEvents: "vehicle_document_events", vehicleDocumentReminders: "vehicle_document_reminders",
  repairComplaints: "repair_complaints", vehicleRepairs: "vehicle_repairs", monthlyTransportRecipients: "monthly_report_recipients",
  monthlyTransportMail: "monthly_report_deliveries",
};
const records = [], indexes = new Map(), inventory = {};
function add(collection, sourcePath, value, target, context = {}) {
  const row = { collection, sourcePath, target, value, context, reasons: new Set(), references: [], disposition: "quarantined" };
  records.push(row);
  return row;
}
for (const [collection, value] of Object.entries(db)) {
  const shape = Array.isArray(value) ? "array" : value && typeof value === "object" ? "object" : typeof value;
  inventory[collection] = { shape, entries: shape === "array" ? value.length : shape === "object" ? Object.keys(value).length : 0,
    proposedTable: targets[collection] ?? null };
  if (Array.isArray(value)) {
    const index = new Map();
    indexes.set(collection, index);
    value.forEach((item, i) => {
      const row = add(collection, collection + "[" + i + "]", item, targets[collection] ?? null);
      if (typeof item?.id === "string" && item.id) {
        if (index.has(item.id)) { index.get(item.id).reasons.add("DUPLICATE_ID"); row.reasons.add("DUPLICATE_ID"); }
        else index.set(item.id, row);
      } else if (!["telemetry", "pickupDrop"].includes(collection)) row.reasons.add("MISSING_ID");
    });
  }
}

const top = (name, id) => indexes.get(name)?.get(id);
const parents = records.slice();
for (const row of parents) {
  const item = row.value ?? {};
  const child = (key, target, parentContext = {}) => {
    if (!Array.isArray(item[key])) return;
    item[key].forEach((element, i) => add(row.collection + "." + key, row.sourcePath + "." + key + "[" + i + "]",
      element, target, { parent: row, ...parentContext }));
  };
  if (row.collection === "routes") {
    child("stops", "route_stops");
    child("pickupPoints", "route_pickup_points");
  }
  if (row.collection === "trips") Object.entries(item.log ?? {}).forEach(([studentId, log], i) =>
    add("trips.log", row.sourcePath + ".log[" + i + "]", log, "trip_student_logs", { parent: row, studentId }));
  if (row.collection === "drivers") child("documents", "document_objects", { bucket: "driver-documents" });
  if (row.collection === "vehicleRepairs") child("bills", "document_objects", { bucket: "vehicle-repair-bills" });
  if (row.collection === "vehicleDocuments") row.context.bucket = "vehicle-documents";
  if (row.collection === "users" && item.externalProfile) {
    const profile = add("users.externalProfile", row.sourcePath + ".externalProfile", item.externalProfile, "supervisor_profiles", { parent: row });
    (item.externalProfile.documents ?? []).forEach((document, i) => add("users.externalProfile.documents",
      profile.sourcePath + ".documents[" + i + "]", document, "document_objects", { parent: profile, bucket: "external-transport-documents" }));
  }
  if (row.collection === "users") add("users.credentials", row.sourcePath + ".credentials", null, "app_user_credentials", { parent: row });
  if (row.collection === "reports") { child("rows", "daily_report_rows"); child("operatorRows", "daily_reports.details"); }
  if (row.collection === "complaints" || row.collection === "alerts")
    child("notes", row.collection === "alerts" ? "alert_notes" : "complaint_notes");
  if (row.collection === "repairComplaints") child("updates", "repair_complaints.details");
}
for (const collection of ["school", "transportSettings"]) if (db[collection]) {
  const row = add(collection, collection, db[collection], targets[collection]);
  row.disposition = "candidate";
}
for (const collection of ["driverProfiles", "vehicleDocumentProfiles", "vehicleDocumentReminders", "monthlyTransportRecipients"]) {
  Object.entries(db[collection] ?? {}).forEach(([id, value], i) => {
    const row = add(collection, collection + "[" + i + "]", value, targets[collection]);
    const related = { driverProfiles: "drivers", vehicleDocumentProfiles: "vehicles", monthlyTransportRecipients: "school" }[collection];
    if (related === "school" && id !== db.school?.id) row.reasons.add("UNRESOLVED_SCHOOL");
    else if (related && !top(related, id)) row.reasons.add("UNRESOLVED_REFERENCE");
    else if (related && related !== "school") row.references.push(top(related, id));
  });
}
Object.entries(db.operationsHistory?.students ?? {}).forEach(([id, timeline], i) => {
  for (const [key, target] of Object.entries({ states: "student_transport_states", events: "student_transport_events", periods: "student_transport_periods" })) {
    (timeline[key] ?? []).forEach((value, j) => {
      const row = add("operationsHistory.students." + key, "operationsHistory.students[" + i + "]." + key + "[" + j + "]", value, target);
      const student = top("students", id);
      if (student) row.references.push(student);
      else if (!timeline.archived) row.reasons.add("UNRESOLVED_REFERENCE");
      if (value.state?.routeId && !top("routes", value.state.routeId)) row.reasons.add("UNRESOLVED_REFERENCE");
      else if (value.state?.routeId) row.references.push(top("routes", value.state.routeId));
    });
  }
  if (timeline.archived) add("operationsHistory.archived", "operationsHistory.students[" + i + "].archived", timeline.archived, null).disposition = "archive_only";
});
Object.entries(db.operationsHistory?.assignments ?? {}).forEach(([id, items], i) =>
  items.forEach((entry, j) => {
    const row = add("operationsHistory.assignments", "operationsHistory.assignments[" + i + "][" + j + "]",
      { ...entry.assignment, date: entry.date }, "route_assignment_history");
    if (!top("routes", id) || entry.assignment?.routeId !== id) row.reasons.add("ASSIGNMENT_HISTORY_KEY_MISMATCH");
    else row.references.push(top("routes", id));
  }));
if (db.operationsHistory?.since !== undefined) add("operationsHistory.since", "operationsHistory.since",
  db.operationsHistory.since, "school_transport_settings.details").disposition = "candidate";
for (const [key, entries] of Object.entries(db.staffAttendance ?? {})) {
  if (!Array.isArray(entries)) {
    add("staffAttendance." + key, "staffAttendance." + key, entries, null).disposition = "archive_only";
    continue;
  }
  entries.forEach((entry, i) => {
    const row = add("staffAttendance." + key, "staffAttendance." + key + "[" + i + "]", entry, null);
    row.disposition = "archive_only";
    row.reasons.add(["challenges","sessions"].includes(key) ? "RETIRED_CREDENTIAL_STATE_DO_NOT_LOAD" : "RETIRED_STAFF_ARCHIVE_ONLY");
  });
}
function unique(collection, field, transform) {
  const seen = new Map();
  for (const row of records.filter(record => record.collection === collection)) {
    const key = transform(row.value);
    if (!key) continue;
    if (seen.has(key)) { seen.get(key).reasons.add(field); row.reasons.add(field); }
    else seen.set(key, row);
  }
}
unique("users", "DUPLICATE_EMAIL", row => String(row.email ?? "").trim().toLowerCase());
unique("students", "DUPLICATE_ADMISSION_NUMBER", row => String(row.admissionNumber ?? row.studentCode ?? "").trim().toUpperCase());
unique("routes", "DUPLICATE_ROUTE_NUMBER", row => row.routeNo);
unique("vehicles", "DUPLICATE_REGISTRATION", row => String(row.regNo ?? "").trim().toUpperCase());
unique("trips", "DUPLICATE_TRIP_KEY", row => JSON.stringify([row.routeId, row.date, row.shift]));
unique("checks", "DUPLICATE_CHECK_KEY", row => JSON.stringify([row.vehicleId, row.date, row.shift]));
for (const collection of ["attendance","driverAttendance","studentAttendance","teacherAttendance"])
  unique(collection, "DUPLICATE_ATTENDANCE_KEY", row => JSON.stringify([row.personType, row.personId, row.date]));

const files = [], seenFiles = new Map();
const samplePattern = /^(?:analysis-|sample-|\[sample\])/i;
for (const row of records) {
  const value = row.value ?? {};
  const input = row.collection === "users.credentials" ? { passwordHash: row.context.parent?.value.passwordHash } : row.value;
  if (row.disposition !== "archive_only") {
    const projected = projectFields(row.collection, input, { serviceDate: row.context.parent?.value.date });
    if (row.collection === "teachers" && (!projected.values.name || !projected.values.employee_id || typeof value.active !== "boolean"))
      row.reasons.add("MISSING_REQUIRED_TEACHER_FIELDS");
    if (row.collection === "teachers" && value.active === true && !value.routeId)
      row.reasons.add("NO_ACTIVE_TRANSPORT_ASSIGNMENT");
    for (const issue of projected.issues) row.reasons.add(issue);
  }
  if (row.disposition === "quarantined") row.reasons.add("SOURCE_RECORD_REQUIRES_OWNER_VERIFICATION");
  if (!row.target && row.disposition !== "archive_only") row.reasons.add("UNMAPPED_COLLECTION");
  if ([value.id, value.name, value.notes, value.title, value.regNo, value.busNumber, value.actor].some(x => typeof x === "string" && samplePattern.test(x)))
    row.reasons.add("DEMO_MARKER");
  if (value.schoolId && value.schoolId !== db.school?.id) row.reasons.add("UNRESOLVED_SCHOOL");
  for (const [key, collection] of Object.entries(referenceKeys)) {
    if (empty(value[key])) continue;
    const parent = top(collection, value[key]);
    if (!parent) row.reasons.add("UNRESOLVED_REFERENCE");
    else if (value.schoolId && parent.value.schoolId && value.schoolId !== parent.value.schoolId) row.reasons.add("CROSS_SCHOOL_REFERENCE");
    else {
      row.references.push(parent);
      const role = key === "parentUserId" ? "parent" : key === "driverUserId" || (key === "userId" && row.collection === "drivers") ? "driver" : null;
      if (role && parent.value.role !== role) row.reasons.add("ACCOUNT_ROLE_MISMATCH");
    }
  }
  if (row.context.parent) row.references.push(row.context.parent);
  if (row.collection === "users.externalProfile" && row.context.parent?.value.role !== "transport_supervisor") row.reasons.add("ACCOUNT_ROLE_MISMATCH");
  if (row.collection === "school" && (!value.id || !value.routingReq || !value.thresholds)) row.reasons.add("INVALID_SCHOOL_CONFIGURATION");
  if (value.fromDate && value.toDate && value.fromDate > value.toDate ||
      value.start && value.end && value.start >= value.end) row.reasons.add("INVALID_SERVICE_PERIOD");
  if (value.startedAt && value.endedAt && Date.parse(value.startedAt) > Date.parse(value.endedAt)) row.reasons.add("EVENT_TIME_ORDER");
  if (value.checkIn && value.checkOut && value.checkIn > value.checkOut) row.reasons.add("ATTENDANCE_TIME_ORDER");
  if (row.collection === "routes.stops" && (value.lat == null) !== (value.lng == null)) row.reasons.add("PARTIAL_COORDINATES");
  if (row.collection === "teacherAttendance") row.reasons.add("DATED_ASSIGNMENT_NOT_VERIFIED");
  const student = row.context.studentId;
  if (student) {
    const parent = top("students", student);
    if (!parent) row.reasons.add("UNRESOLVED_TRIP_STUDENT");
    else {
      row.references.push(parent);
      if (parent.value.routeId !== row.context.parent?.value.routeId) row.reasons.add("TRIP_STUDENT_ROUTE_REVIEW");
    }
  }
  const dates = ["date","fromDate","toDate","admissionDate"];
  if (dates.some(key => !empty(value[key]) && !date(value[key]))) row.reasons.add("INVALID_DATE");
  if (row.collection === "routes" && (!Array.isArray(value.geometry) || value.geometry.length < 2)) row.reasons.add("NO_VERIFIED_ROUTE_GEOMETRY");
  if (row.collection === "routes.stops" && value.coordinatesVerified !== true) row.reasons.add("UNVERIFIED_STOP_COORDINATES");
  if (row.collection === "routes.pickupPoints" &&
      (typeof value.position !== "number" || value.position < 0 || value.position > 1)) row.reasons.add("INVALID_SCHEMATIC_POSITION");
  if (row.collection === "students" && !value.routeId) row.reasons.add("NO_ACTIVE_TRANSPORT_ASSIGNMENT");
  if (row.collection === "attendance" || row.collection.endsWith("Attendance") && !row.collection.startsWith("staffAttendance")) {
    const kind = value.personType ?? row.collection.replace(/Attendance$/, "");
    const parent = top(kind === "driver" ? "drivers" : kind === "teacher" ? "teachers" : "students", value.personId);
    if (!parent) row.reasons.add("UNRESOLVED_ATTENDANCE_PERSON");
    else row.references.push(parent);
    if (row.target === "legacy_attendance") row.reasons.add("LEGACY_MARK_NOT_LIVE_TRANSPORT_ATTENDANCE");
    if (kind === "teacher" && !value.transportRouteId) row.reasons.add("UNVERIFIED_TEACHER_ROUTE");
  }
  if (row.collection === "users") {
    if (!roles.has(value.role)) row.reasons.add("UNSUPPORTED_ROLE");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email ?? "")) row.reasons.add("INVALID_EMAIL");
    const [salt, hash, ...extra] = String(value.passwordHash ?? "").split(":");
    if (extra.length || !/^[a-f0-9]{32}$/i.test(salt) || !/^[a-f0-9]{128}$/i.test(hash ?? "")) row.reasons.add("INVALID_SCRYPT_HASH");
    else if (["AdminPassword123!", "TransportPassword123!", "DriverPassword123!"].some(password =>
      timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash,"hex")))) row.reasons.add("KNOWN_DEVELOPMENT_PASSWORD");
  }
  if (row.context.bucket) {
    const bucket = row.context.bucket;
    if (!locations[bucket].includes(value.id)) row.reasons.add("DOCUMENT_MISSING");
    else {
      const reference = bucket + "/" + value.id;
      const bytes = fs.readFileSync(path.join(dataDir, reference));
      const hash = sha256(bytes);
      if (typeof value.size === "number" && value.size !== bytes.length) row.reasons.add("DOCUMENT_SIZE_MISMATCH");
      if (value.mimeType === "image/png" && bytes.subarray(0,8).toString("hex") !== "89504e470d0a1a0a") row.reasons.add("DOCUMENT_MIME_MISMATCH");
      if (seenFiles.has(reference)) row.reasons.add("DUPLICATE_DOCUMENT_REFERENCE");
      seenFiles.set(reference, hash);
      files.push({ sourcePath: row.sourcePath, bucket, size: bytes.length, sha256: hash });
    }
  }
}
for (const [bucket, names] of Object.entries(locations)) {
  for (const [i, name] of names.entries()) {
    const reference = bucket + "/" + name;
    if (seenFiles.has(reference)) continue;
    const bytes = fs.readFileSync(path.join(dataDir, reference));
    const hash = sha256(bytes);
    const row = add("storage.unlinked", "storage." + bucket + "[" + i + "]", null, null);
    row.reasons.add("ORPHAN_DOCUMENT");
    seenFiles.set(reference, hash);
    files.push({ sourcePath: row.sourcePath, bucket, size: bytes.length, sha256: hash });
  }
}
for (const route of records.filter(row => row.collection === "routes")) {
  const value = route.value;
  const candidates = (db.vehicles ?? []).filter(bus => bus.routeId === value.id || bus.id === value.vehicleId);
  if (!value.vehicleId && candidates.length) route.reasons.add("REVERSE_ONLY_BUS_ASSIGNMENT");
  if (candidates.length !== 1) route.reasons.add("BUS_ASSIGNMENT_REQUIRES_RECONCILIATION");
  for (const bus of candidates) {
    const link = add("derived.routeAssignments","derived.routeAssignments[" + records.filter(row => row.collection === "derived.routeAssignments").length + "]",
      null,"route_assignments");
    link.reasons.add("ASSIGNMENT_REQUIRES_ROSTER_APPROVAL");
    link.references.push(route, top("vehicles",bus.id));
    const drivers = (db.drivers ?? []).filter(driver => driver.vehicleId === bus.id || driver.id === bus.driverId || driver.id === value.driverId);
    for (const driver of drivers) link.references.push(top("drivers",driver.id));
    if (drivers.length !== 1 || (value.driverId && value.driverId !== bus.driverId) ||
        (drivers[0]?.routeId && drivers[0].routeId !== value.id)) {
      link.reasons.add("CONFLICTING_BUS_DRIVER_ASSIGNMENT");
      route.reasons.add("CONFLICTING_BUS_DRIVER_ASSIGNMENT");
      top("vehicles",bus.id).reasons.add("CONFLICTING_BUS_DRIVER_ASSIGNMENT");
      for (const driver of drivers) top("drivers",driver.id).reasons.add("CONFLICTING_BUS_DRIVER_ASSIGNMENT");
    }
  }
}
let changed = true;
while (changed) {
  changed = false;
  for (const row of records) {
    if (row.reasons.has("DEMO_MARKER") || row.reasons.has("DEMO_LINK")) continue;
    if (row.references.some(parent => parent?.reasons.has("DEMO_MARKER") || parent?.reasons.has("DEMO_LINK"))) {
      row.reasons.add("DEMO_LINK");
      changed = true;
    }
  }
}
for (const row of records) if (row.disposition === "candidate" && row.reasons.size) row.disposition = "quarantined";
const totals = { candidate: 0, quarantined: 0, archive_only: 0 };
const reasonCounts = {};
const collections = {};
const reportRows = records.map(({ collection, sourcePath, target, disposition, reasons }) => {
  totals[disposition]++;
  collections[collection] ??= { candidate: 0, quarantined: 0, archive_only: 0 };
  collections[collection][disposition]++;
  for (const reason of reasons) reasonCounts[reason] = (reasonCounts[reason] ?? 0) + 1;
  return { sourcePath, target, disposition, reasons: [...reasons].sort() };
});
for (const [file, original] of filesBefore) {
  if (!original.equals(fs.readFileSync(path.join(root, file)))) throw Error("Source JSON changed during dry run; repeat from a stable snapshot.");
}
for (const bucket of buckets) {
  const listed = fs.existsSync(path.join(dataDir, bucket)) ? fs.readdirSync(path.join(dataDir, bucket)).sort() : [];
  if (JSON.stringify(listed) !== JSON.stringify(locations[bucket])) throw Error("Private document inventory changed during dry run.");
}
for (const [reference, hash] of seenFiles) {
  if (sha256(fs.readFileSync(path.join(dataDir, reference))) !== hash) throw Error("Document bytes changed during dry run.");
}
const report = {
  sourceMapping: { actualArrivalTimeMappedAsLocalClock: (db.trips ?? []).filter(row =>
    projectFields("trips",row).values.actual_arrival_time !== undefined).length,
    issueRows: records.filter(row => [...row.reasons].some(reason => /^(?:UNMAPPED_SOURCE_FIELDS|UNDECLARED_FIELD_MAPPING|INVALID_FIELD:|MISSING_FIELD:|CONFLICTING_FIELD:)/.test(reason))).length,
    sourceRowsLoaded: 0 },
  format: 2, mappingCollections: Object.keys(specification).length, mode: "read-only validation; no database or storage connection",
  inputFiles: [...filesBefore].map(([file, bytes]) => ({ file, bytes: bytes.length, sha256: sha256(bytes) })),
  ignoredToolingFiles: ["package.json", "package-lock.json", "tsconfig.json", ".next/", "node_modules/"],
  duplicateBackupMatchesPrimary: filesBefore.get("../premia-backup-before-database-migration.json")?.equals(source) ?? false,
  sourceFilesRechecked: true, inventory, totals, collections, reasonCounts, files, records: reportRows,
};
if (require.main === module) process.stdout.write(JSON.stringify(report, null, 2) + "\n");
module.exports = { report, records };

