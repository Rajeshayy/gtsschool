/* Populate linked, fictional analysis records without replacing existing records or logins. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const file = path.resolve(__dirname, "..", "data", "premia.json");
const originalText = fs.readFileSync(file, "utf8");
const original = JSON.parse(originalText);
const db = JSON.parse(originalText);
const dateArgument = process.argv.find(argument => argument.startsWith("--date="));
const today = dateArgument ? dateArgument.slice(7) : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
assert.equal(new Date(today).toISOString().slice(0, 10), today);
const dryRun = process.argv.includes("--dry-run");
assert(dryRun, "This sample generator creates extra routes. Only --dry-run is available with the fixed route catalog.");
const schoolId = db.school.id;
const actor = "[Sample] Analysis dataset";
const timestamp = new Date().toISOString();
const shiftDate = (date, days) => { const value = new Date(`${date}T00:00:00Z`); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10); };
const at = (date, time) => new Date(`${date}T${time}:00+05:30`).toISOString();
const sid = (kind, number) => `analysis-${kind}-${String(number).padStart(2, "0")}`;
const phone = number => String(number).padStart(10, "0"); // Deliberately non-dialable sample numbers.
const add = (collection, record) => {
  if (!Array.isArray(db[collection])) db[collection] = [];
  const existing = db[collection].find(item => item.id === record.id);
  if (existing) return existing;
  db[collection].push(record);
  return record;
};
const base = { schoolId, active: true, createdAt: timestamp, updatedAt: timestamp };
const future = shiftDate(today, 365);
const termStart = `${today.slice(0, 4)}-06-01`;
const month = today.slice(0, 7);
const dates = [];
for (let date = today; dates.length < 10; date = shiftDate(date, -1)) {
  if (new Date(date).getUTCDay() !== 0) dates.unshift(date);
}

const routeDefinitions = [
  ["Manikonda", "Puppalaguda", "Alkapur", "Narsingi", 17.402, 78.375],
  ["Tolichowki", "Shaikpet", "Rethibowli", "Mehdipatnam", 17.397, 78.412],
  ["Rajendranagar", "Budvel", "Hyderguda", "Attapur", 17.325, 78.414],
  ["Bandlaguda", "Sun City", "Hydershakote", "Langar Houz", 17.354, 78.391],
];
const driverNames = ["Ravi Kumar", "Imran Ali", "Suresh Naik", "Joseph Paul"];
const routes = [], vehicles = [], drivers = [];
const nextRouteNumber = Math.max(0, ...db.routes.map(route => route.routeNo || 0)) + 1;
for (let i = 0; i < 4; i++) {
  const [origin, stop2, stop3, stop4, latitude, longitude] = routeDefinitions[i];
  const vehicleId = sid("vehicle", i + 1), driverId = sid("driver", i + 1), routeId = sid("route", i + 1);
  const stops = [origin, stop2, stop3, stop4].map((name, index) => ({ id: `${routeId}-stop-${index + 1}`, name: `[Sample] ${name} Pickup`, time: `07:${String(index * 10 + 5).padStart(2, "0")}`, pmTime: `15:${String(50 - index * 10).padStart(2, "0")}`, lat: latitude + index * 0.003, lng: longitude + index * 0.004 }));
  const route = add("routes", { id: routeId, schoolId, routeNo: nextRouteNumber + i, routeCode: `SAMPLE-RT-${i + 1}`, name: `[Sample] ${origin} → Premia`, startLocation: `[Sample] ${origin}`, endLocation: db.school.name, vehicleId, driverId, additionalPassengers: 2, active: true, estimatedDistanceKm: 9 + i * 2, estimatedDurationMin: 35 + i * 5, stops, pickupPoints: [{ id: `${routeId}-map-pickup`, name: `[Sample] ${origin} Map Pickup`, position: 0.45 }] });
  const vehicle = add("vehicles", { id: vehicleId, schoolId, busNumber: `SAMPLE-BUS-${i + 1}`, regNo: `SAMPLE-BUS-${i + 1}`, type: "Bus", ownership: "Owned", seatsPermitted: 40, driverId, routeId, attendant: `[Sample] Attendant ${i + 1}`, attendantPhone: phone(200 + i), gpsDeviceId: `SAMPLE-GPS-${i + 1}`, rfidReaderId: `SAMPLE-RFID-${i + 1}`, odo: 12000 + i * 3000, serviceKm: 10000, lastServiceKm: 10000 + i * 3000, lastServiceDate: shiftDate(today, -30), nextServiceDate: shiftDate(today, 30), fcExpiry: future, permitExpiry: future, insuranceExpiry: future, pucExpiry: shiftDate(today, 120), taxExpiry: shiftDate(today, 90), extinguisherExpiry: future, firstAidExpiry: future, speedGovDue: future, gpsCertExpiry: future, cctvWorking: true, gpsOk: false, inWorkshop: false, status: "Active", active: true });
  const driver = add("drivers", { id: driverId, employeeId: `SAMPLE-DRV-${i + 1}`, schoolId, name: `[Sample] ${driverNames[i]}`, email: `sample.driver${i + 1}@example.invalid`, phone: phone(300 + i), address: `[Sample] ${origin}, Hyderabad`, experience: `${5 + i} years (sample)`, licenceNo: `SAMPLE-LIC-${i + 1}`, licenceExpiry: future, badgeNo: `SAMPLE-BADGE-${i + 1}`, badgeExpiry: future, policeVerified: "Pending", policeExpiry: future, medicalExpiry: future, vehicleId, routeId, userId: null, availabilityStatus: "Available", active: true, documents: [] });
  routes.push(route); vehicles.push(vehicle); drivers.push(driver);
  for (const shift of ["AM", "PM"]) add("schedules", { id: `${routeId}-${shift}-schedule`, routeId, vehicleId, driverId, tripType: shift, departureTime: shift === "AM" ? "07:00" : "15:15", expectedArrival: shift === "AM" ? "08:00" : "16:10", daysOfOperation: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], active: true, notes: "[Sample] Analysis schedule; no live GPS feed.", createdAt: timestamp });
}

const studentNames = ["Aarav Reddy", "Diya Sharma", "Ishaan Rao", "Ananya Patel", "Vihaan Mehta", "Sara Khan", "Arjun Nair", "Myra Das", "Kabir Shah", "Aadhya Iyer", "Reyansh Varma", "Zoya Ali"];
assert.deepEqual(db.users, original.users, "Existing logins must remain unchanged");
for (const [key, collection] of Object.entries(original)) if (Array.isArray(collection)) for (const item of collection) assert.deepEqual(db[key].find(row => row.id === item.id), item, `Existing ${key} record changed`);
const summary = { label: "Fictional analysis data, not live operational data", date: today, added: Object.fromEntries(Object.entries(db).filter(([key, value]) => Array.isArray(value)).map(([key, value]) => [key, value.length - (original[key]?.length || 0)]).filter(([, count]) => count)), totals: Object.fromEntries(Object.entries(db).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, value.length])) };
if (!dryRun) {
  // Refuse to overwrite a concurrent app edit made while preparing the seed.
  assert.equal(fs.readFileSync(file, "utf8"), originalText, "Application data changed during seeding; rerun the command");
  const backupDirectory = path.join(path.dirname(file), "backups");
  fs.mkdirSync(backupDirectory, { recursive: true });
  const backup = path.join(backupDirectory, `before-analysis-${Date.now()}.json`);
  fs.writeFileSync(backup, originalText, { flag: "wx" });
  const temporary = `${file}.analysis-${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(db, null, 2));
  assert.equal(fs.readFileSync(file, "utf8"), originalText, "Application data changed before save; rerun the command");
  fs.renameSync(temporary, file);
  fs.writeFileSync(path.join(path.dirname(file), "analysis-seed-summary.json"), JSON.stringify(summary, null, 2));
  console.log(`Backup saved: ${backup}`);
}
console.log(JSON.stringify({ dryRun, ...summary }, null, 2));
