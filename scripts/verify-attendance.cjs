const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { NextRequest } = require("next/server");
const XLSX = require("xlsx");

const root = path.resolve(__dirname, "..");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === "server-only") request = "next/dist/compiled/server-only/empty";
  return resolve.call(this, request.startsWith("@/") ? path.join(root, request.slice(2)) : request, ...args);
};
require.extensions[".ts"] = (module, filename) => {
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(compiled.outputText, filename);
};

async function run() {
  const previousDirectory = process.cwd();
  const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "premia-attendance-"));
  try {
    process.chdir(testDirectory);
    const { readDb, mutateDb, todayIST } = require("../lib/db/index.ts");
    const { createSessionToken, SESSION_COOKIE_NAME } = require("../lib/auth/token.ts");
    const api = require("../app/api/attendance/management/route.ts");
    const personHistory = require("../app/api/attendance/[personType]/[id]/route.ts");
    const [admin, transport] = readDb().users;
    const today = todayIST();
    const oldDate = "2025-01-15";
    mutateDb(db => {
      const schoolId = admin.schoolId;
      const route = db.routes[0];
      for (const [index, busRoute] of db.routes.entries()) {
        db.vehicles.push({ id: index ? "bus-" + index : "test-bus", schoolId, regNo: "TEST-" + index,
          busNumber: "Bus " + (index + 1), routeId: busRoute.id, driverId: index ? null : "driver" });
      }
      route.geometry = [{ lat: 17.4, lng: 78.4 }, { lat: 17.41, lng: 78.42 }];
      route.stops.push({ id: "main", name: "Main Stop", lat: 17.4, lng: 78.4, coordinatesVerified: true },
        { id: "drop", name: "Drop Stop", lat: 0, lng: 0 });
      db.teachers.push({ id: "academic-only", schoolId, fullName: "Unassigned Teacher", teacherCode: "T-0", active: true });

      db.drivers.push({ id: "driver", schoolId, name: "Test Driver", employeeId: "DRV-1", vehicleId: "test-bus", routeId: route.id });
      db.students.push(
        { id: "commuter", schoolId, name: "Commuter", cls: "6", section: "A", active: true, routeId: route.id, parentPhone: "PRIVATE", stop: "" },
        { id: "walker", schoolId, name: "Walker", cls: "6", section: "A", active: true, routeId: null, stop: "" },
        { id: "other", schoolId: "another-school", name: "Other School", cls: "6", active: true, routeId: null, stop: "" },
      );
      db.trips.push({ id: "test-trip", date: today, routeId: route.id, vehicleId: "test-bus", shift: "AM",
        log: { commuter: { status: "dropped", boardAt: "07:30", dropAt: "08:00", otp: "PRIVATE" } } });
      db.attendance.push({ id: "legacy-driver", date: oldDate, personType: "driver", personId: "driver",
        personName: "Test Driver", status: "Leave", updatedAt: oldDate + "T06:00:00Z" });
    });
    const endpoint = "/api/attendance/management";
    async function request(url, user, method = "GET", payload) {
      const headers = {};
      if (user) {
        const token = await createSessionToken({ sub: user.id, role: user.role, schoolId: user.schoolId, email: user.email, fullName: user.fullName });
        headers.cookie = SESSION_COOKIE_NAME + "=" + token;
      }
      if (payload) headers["Content-Type"] = "application/json";
      return new NextRequest("http://localhost" + url, { method, headers, body: payload ? JSON.stringify(payload) : undefined });
    }
    const get = async (user, query = "") => api.GET(await request(endpoint + query, user));
    const post = async (body, user = admin) => api.POST(await request(endpoint, user, "POST", body));
    const del = async (kind, id, user = admin) => api.DELETE(await request(endpoint + "?" + new URLSearchParams({ kind, id }), user, "DELETE"));
    const mark = (kind, personIds, values) => post({ kind, personIds, date: today, status: "Present", ...values });
    assert.equal((await get(null)).status, 401);
    assert.equal((await get(admin, "?from=2025-02-30")).status, 400);

    const driver = (await (await mark("driver", ["driver"], { checkIn: "07:00", checkOut: "15:00" })).json()).records[0];
    const late = (await (await mark("driver", ["driver"], { status: "Late", checkIn: "07:30" })).json()).records[0];
    assert.equal(driver.id, late.id);
    assert.equal(driver.createdAt, late.createdAt);
    assert.equal(readDb().driverAttendance.length, 1);
    const driverHistory = await (await get(admin, `?kind=driver&from=${oldDate}&to=${oldDate}`)).json();
    assert.equal(driverHistory.rows[0].status, "Leave");
    assert.equal((await mark("driver", ["driver"], { checkIn: "16:00", checkOut: "07:30" })).status, 400);
    assert.equal((await (await get(transport, "?kind=driver&bus=Bus%201")).json()).rows[0].checkIn, "07:30");


    const roster = await (await get(transport, "?kind=student")).json();
    assert.equal(roster.roster.length, 1);
    assert.equal(roster.rows[0].checkIn, "07:30");
    assert.equal(roster.rows[0].checkOut, "08:00");
    assert.equal(roster.rows[0].person.cls, "6");
    assert.equal(roster.rows[0].person.section, "A");
    assert(!JSON.stringify(roster).includes("PRIVATE"));
    const adminRows = await (await get(admin, "?kind=student&cls=6&section=A")).json();
    assert.deepEqual(adminRows.rows, roster.rows);
    assert.equal((await personHistory.GET(await request("/api/attendance/student/walker", transport),
      { params: Promise.resolve({ personType: "student", id: "walker" }) })).status, 404);
    const history = await (await personHistory.GET(await request("/api/attendance/student/commuter", transport),
      { params: Promise.resolve({ personType: "student", id: "commuter" }) })).json();
    assert.equal(history.days.find(day => day.date === today).status, "Present");
    assert.equal((await mark("student", ["commuter"])).status, 403);
    assert.equal(readDb().studentAttendance.length, 0);
    const tripApi = require("../app/api/trips/route.ts");
    assert.equal((await tripApi.POST(await request("/api/trips", admin, "POST",
      { action: "mark", tripId: "test-trip", studentId: "walker", kind: "board" }))).status, 403);
    const calendarStudent = require("../app/api/transport/operations-calendar/students/[id]/route.ts");
    assert.equal((await calendarStudent.GET(await request("/api/transport/operations-calendar/students/walker", transport),
      { params: Promise.resolve({ id: "walker" }) })).status, 404);

    const routeId = readDb().routes[0].id;
    const teacherFields = { action: "addTeacher", fullName: "Test Teacher", teacherCode: "T-1", routeId };
    assert.equal((await post({ ...teacherFields, routeId: "invalid" }, transport)).status, 400);
    const teacher = (await (await post(teacherFields, transport)).json()).teacher;
    assert.equal((await post(teacherFields, transport)).status, 409);
    assert.equal((await mark("teacher", ["academic-only"])).status, 404);
    const markTeacher = (await (await post({ kind: "teacher", personIds: [teacher.id], date: today, status: "Half Day",
      checkIn: "07:20", checkOut: "15:10" }, transport)).json()).records[0];
    const teacherReport = await (await get(transport, "?kind=teacher&routeId=" + routeId)).json();
    assert.equal(teacherReport.roster.length, 1);
    assert.equal(teacherReport.rows[0].status, "Half Day");
    assert.equal(teacherReport.rows[0].person.bus, "Bus 1");
    assert.equal(teacherReport.rows[0].checkOut, "15:10");
    const excel = await get(transport, "?kind=teacher&format=xlsx");
    const book = XLSX.read(await excel.arrayBuffer());
    assert.equal(book.Sheets.Attendance.B2.v, "Test Teacher");
    assert.equal(book.Sheets.Summary.G1, undefined);
    const pdf = await get(admin, "?format=pdf");
    assert((await pdf.text()).startsWith("%PDF-1.4"));
    assert.equal((await del("teacher", markTeacher.id)).status, 200);

    const map = require("../app/api/tracking/buses/route.ts");
    const trackingURL = "/api/tracking/buses";
    const mapData = await (await map.GET(await request(trackingURL, transport))).json();
    assert.deepEqual(mapData.mapRoutes.map(route => route.routeNo), [1, 2, 3, 4]);
    assert.deepEqual(mapData.mapRoutes.map(route => route.busNumber), ["Bus 1", "Bus 2", "Bus 3", "Bus 4"]);
    assert.equal(mapData.mapRoutes[0].driverName, "Test Driver");
    assert.equal(mapData.mapRoutes[0].geometry.length, 2);
    assert.equal(mapData.mapRoutes[0].stops.length, 1);
    assert.equal(mapData.mapRoutes[0].lastLocation, null);
    assert.equal((await map.GET(await request(trackingURL, null))).status, 401);

    const upload = require("../app/api/students/bulk/route.ts");
    const bulkUrl = "/api/students/bulk";
    async function preview(filename, bytes) {
      const form = new FormData();
      form.set("file", new File([bytes], filename));
      const authorized = await request(bulkUrl, transport);
      const response = await upload.POST(new NextRequest("http://localhost" + bulkUrl, {
        method: "POST", headers: { cookie: authorized.headers.get("cookie") }, body: form,
      }));
      assert.equal(response.status, 200);
      return (await response.json()).preview;
    }
    const columns = ["Student Name", "Admission Number", "Class", "Section", "Parent Name", "Parent Phone", "Assigned Route",
      "Bus Number", "Pickup Point", "Drop-off Point", "Uses Transport"];
    const row = ["CSV Student", "0014", "4", "B", "Parent", "+91 98765 43210", "Route 1", "Bus 1", "Main Stop", "Drop Stop", "Yes"];
    const csv = [columns, row].map(cells => cells.join(",")).join("\r\n");
    const csvPreview = await preview("transport.csv", csv);
    assert.equal(csvPreview[0].row.studentCode, "0014");
    assert.equal(csvPreview[0].routeName, "Route 1");
    assert.equal(csvPreview[0].transportUser, true);
    assert.deepEqual(csvPreview[0].errors, []);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([columns, ["Excel Student", "XLSX-01",
      "5", "A", "Guardian", "9876543210", "", "Bus 1", "Main Stop", "Drop Stop", "Yes"]]), "Transport");
    const excelRows = await preview("transport.xlsx", XLSX.write(workbook, { bookType: "xlsx", type: "buffer" }));
    assert.equal(excelRows[0].row.routeId, routeId);
    assert.equal(excelRows[0].row.drop, "Drop Stop");
    const saveImport = async rows => upload.POST(await request(bulkUrl, transport, "POST", { action: "import", rows }));
    const imported = await (await saveImport([
      csvPreview[0].row, excelRows[0].row,
      { ...csvPreview[0].row, routeId: "", route: "", bus: "", stop: "", drop: "", transport: "No", studentCode: "UNASSIGNED" },
      { ...csvPreview[0].row, name: "", studentCode: "INVALID", parentPhone: "bad" },
      { ...csvPreview[0].row, name: "Mismatch", studentCode: "BUS-MISMATCH", bus: "Bus 2" },
    ])).json();
    assert.deepEqual(imported.totals, { imported: 2, skipped: 1, duplicate: 0, failed: 2 });
    assert.equal(readDb().students.find(student => student.studentCode === "0014").dropStop, "Drop Stop");
    const repeated = await (await saveImport([csvPreview[0].row, excelRows[0].row])).json();
    assert.deepEqual(repeated.totals, { imported: 0, skipped: 0, duplicate: 2, failed: 0 });
    assert.equal(readDb().students.length, 5);
    assert.equal((await upload.GET(await request(bulkUrl, transport))).status, 403);
    const legacy = require("../app/api/students/route.ts");
    const legacyImport = await (await legacy.POST(await request("/api/students", admin, "POST",
      { action: "import_csv", csv }))).json();
    assert.deepEqual(legacyImport.totals, { imported: 0, skipped: 0, duplicate: 1, failed: 0 });
    console.log("Passed transport-only attendance, role scope, four map routes, XLSX/CSV import, validation, duplicate protection, and persistence.");

  } finally {
    process.chdir(previousDirectory);
    const database = path.join(testDirectory, "data", "premia.json");
    if (fs.existsSync(database)) fs.unlinkSync(database);
    const dataDirectory = path.dirname(database);
    if (fs.existsSync(dataDirectory)) fs.rmdirSync(dataDirectory);
    fs.rmdirSync(testDirectory);
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
