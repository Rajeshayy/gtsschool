"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const ts = require("typescript");
const { NextRequest } = require("next/server");
const root = path.resolve(__dirname, "..");
const packageDir = path.join(root, "tmp/premia-supabase-local-qa/node_modules/@electric-sql/pglite");
const { PGlite } = require(packageDir);
const { btree_gist } = require(path.join(packageDir, "dist/contrib/btree_gist.cjs"));
const school = "00000000-0000-0000-0000-00000000a001";

async function run() {
  const db = new PGlite({ extensions: { btree_gist } });
  const cache = new Map();
  let auditConflict = false;
  let jsonAccess = 0;
  const statements = {
    login: "select * from premia_auth.login_account($1)",
    session: "select * from premia_auth.session_account($1,$2)",
    register: "select * from premia_auth.register_account($1,$2,$3,$4,$5,$6,$7)",
    adminCreate: "select * from premia_auth.admin_create_account($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
    accounts: "select * from premia_auth.managed_accounts($1,$2,$3)",
    manage: "select premia_auth.manage_account($1,$2,$3,$4,$5,$6) as payload",
    studentRead: "select premia_auth.student_workspace($1,$2) as payload",
    studentWrite: "select premia_auth.save_student_workspace($1,$2,$3,$4,$5) as payload",
    attendanceRead: "select premia_auth.attendance_workspace($1,$2) as payload",
    attendanceWrite: "select premia_auth.save_attendance_workspace($1,$2,$3,$4) as payload",
  };
  function load(file) {
    file = path.resolve(root, file);
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    function resolve(name) {
      if (name === "server-only") return {};
      if (name === "node:fs" || name === "fs") return new Proxy(fs, {
        get(target, key) {
          const value = target[key];
          if (!["readFileSync","writeFileSync","readFile","writeFile","renameSync","unlinkSync"].includes(key)) return value;
          return (...args) => {
            const targets = key === "renameSync" ? args.slice(0,2) : args.slice(0,1);
            for (const candidate of targets) {
              if (typeof candidate === "string" && path.resolve(candidate).startsWith(path.join(root,"data")+path.sep)) {
                jsonAccess++;
                throw Error("Application source-data filesystem access is forbidden in SQL tests.");
              }
            }
            return value(...args);
          };
        },
      });
      if (name === "@/lib/supabase/runtime-postgres") return {
        queryRuntimeAccount: (operation, values) => {
          const parameters = [...values];
          if (auditConflict && operation === "manage") parameters[5] = "fixture-audit-conflict";
          if (auditConflict && operation === "studentWrite") {
            const payload = JSON.parse(parameters[4]);
            payload.activities[0].id = "fixture-audit-conflict";
            parameters[4] = JSON.stringify(payload);
          }
          return db.query(statements[operation], parameters);
        },
      };
      if (name === "@/lib/db") return new Proxy({
        ...load("lib/db/constants.ts"), ...load("lib/db/types.ts"),
        pushActivity: load("lib/db/index.ts").pushActivity,
      }, { get(target, key) {
        if (key in target) return target[key];
        return () => { throw Error("JSON persistence was accessed."); };
      } });
      if (name.startsWith("@/") || name.startsWith(".")) {
        const base = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.resolve(path.dirname(file), name);
        for (const candidate of [base + ".ts", path.join(base, "index.ts")]) {
          if (fs.existsSync(candidate)) return load(candidate);
        }
      }
      return require(name);
    }
    new Function("require", "exports", code)(resolve, exports);
    return exports;
  }
  const previousFlag = process.env.PREMIA_ACCOUNT_STORE;
  const previousDataFlag = process.env.PREMIA_DATA_STORE;
  process.env.PREMIA_ACCOUNT_STORE = "postgres";
  process.env.PREMIA_DATA_STORE = "postgres";
  let server;
  let assertions = 0;
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create role authenticator;create schema extensions;");
    for (const file of ["009_loepvqirejlkgsewzzkx_phase1.sql", "006_auth_access_review.sql", "007_public_registration_review.sql", "008_managed_account_creation_review.sql", "010_account_management_review.sql", "011_student_repository_review.sql", "012_attendance_repository_review.sql"]) {
      await db.exec(fs.readFileSync(path.join(root, "migration/supabase", file), "utf8"));
    }
    const password = load("lib/auth/password.ts");
    await db.query("insert into transport.schools(id,name) values($1,'Isolated fixture'),('other-school','Other fixture')", [school]);
    const fixtures = [
      ["admin", school, "admin", true], ["transport", school, "transport_admin", true],
      ["other", "other-school", "admin", true], ["parent", school, "parent", true],
      ["inactive", school, "admin", false], ["external", school, "transport_supervisor", true],
    ];
    for (const [id, schoolId, role, active] of fixtures) {
      await db.query("insert into transport.app_users(id,school_id,email,full_name,role,active) values($1,$2,$3,$1,$4,$5)",
        [id, schoolId, id + "@fixture.invalid", role, active]);
      await db.query("insert into transport_credentials.app_user_credentials(school_id,user_id,scrypt_hash) values($1,$2,$3)",
        [schoolId, id, password.hashPassword("Fixture-pass-123")]);
    }
    await db.query("insert into transport.activities(school_id,id,activity_type) values($1,'fixture-audit-conflict','user_updated')", [school]);
    await db.query("insert into transport.routes(school_id,id,route_no,name,active,source_classification) values($1,'route',1,'Fixture Route',true,'demo')", [school]);
    await db.query("insert into transport.route_pickup_points(school_id,id,route_id,name,schematic_position,source_classification) values($1,'pickup','route','Fixture Stop',0.5,'demo')", [school]);
    await db.query("insert into transport.vehicles(school_id,id,registration,active,source_classification,details) values($1,'bus','QA-BUS',true,'demo',$2::jsonb)",[school,JSON.stringify({busNumber:"QA-1",type:"Bus",ownership:"Owned",seatsPermitted:20})]);
    await db.query("insert into transport.drivers(school_id,id,name,active,source_classification) values($1,'driver','Fixture driver',true,'demo')",[school]);
    await db.query("insert into transport.route_assignments(school_id,id,route_id,vehicle_id,driver_id,effective_from,source_classification) values($1,'assignment','route','bus','driver','2020-01-01','demo')",[school]);
    await db.exec("set role premia_runtime");
    const routes = new Map([
      ["/api/auth/login", load("app/api/auth/login/route.ts")],
      ["/api/auth/register", load("app/api/auth/register/route.ts")],
      ["/api/auth/me", load("app/api/auth/me/route.ts")],
      ["/api/auth/logout", load("app/api/auth/logout/route.ts")],
      ["/api/users", load("app/api/users/route.ts")],
      ["/api/people", load("app/api/people/route.ts")],
      ["/api/admin/settings", load("app/api/admin/settings/route.ts")],
      ["/api/transport/settings", load("app/api/transport/settings/route.ts")],
      ["/api/students", load("app/api/students/route.ts")],
      ["/api/students/bulk", load("app/api/students/bulk/route.ts")],
      ["/api/transport/students", load("app/api/transport/students/route.ts")],
      ["/api/attendance/management",load("app/api/attendance/management/route.ts")],
    ]);
    const detailRoute = load("app/api/users/[id]/route.ts");
    const studentRoute = load("app/api/students/[id]/route.ts");
    const assignmentRoute = load("app/api/transport/students/[id]/route.ts");
    const attendanceHistoryRoute=load("app/api/attendance/[personType]/[id]/route.ts");
    server = http.createServer(async (incoming, outgoing) => {
      try {
        const chunks = [];
        for await (const chunk of incoming) chunks.push(chunk);
        const url = new URL(incoming.url, "http://127.0.0.1");
        const match = url.pathname.match(/^\/api\/(users|students|transport\/students)\/([^/]+)$/);
        const attendanceMatch=url.pathname.match(/^\/api\/attendance\/([^/]+)\/([^/]+)$/);
        const handlers = routes.get(url.pathname) || (attendanceMatch ? attendanceHistoryRoute : match ?
          match[1] === "users" ? detailRoute : match[1] === "students" ? studentRoute : assignmentRoute : undefined);
        const handler = handlers?.[incoming.method];
        if (!handler) { outgoing.writeHead(404).end(); return; }
        const request = new NextRequest(url, {
          method: incoming.method, headers: incoming.headers,
          ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
        });
        const response = await handler(request, { params: Promise.resolve({
          id:attendanceMatch?.[2]??match?.[2],personType:attendanceMatch?.[1],
        }) });
        outgoing.writeHead(response.status, Object.fromEntries(response.headers));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      } catch {
        outgoing.writeHead(500, { "Content-Type": "application/json" }).end('{"success":false,"error":"Fixture request failed"}');
      }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    async function request(endpoint, method = "GET", body, cookie) {
      const result = await fetch(base + endpoint, {
        method, headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = await result.json();
      assertions++;
      assert.ok(!JSON.stringify(data).includes("passwordHash") && !JSON.stringify(data).includes("scrypt_hash"));
      return { status: result.status, data, cookie: result.headers.get("set-cookie")?.split(";")[0] };
    }
    async function login(email, secret = "Fixture-pass-123") {
      return request("/api/auth/login", "POST", { email, password: secret });
    }
    const admin = await login("admin@fixture.invalid");
    assert.equal(admin.status, 200);
    assert.ok(admin.cookie);
    assert.equal((await request("/api/auth/me", "GET", undefined, admin.cookie)).status, 200);
    const tokens = load("lib/auth/token.ts");
    const tokenInput = { sub: "admin", schoolId: school, role: "admin", email: "admin@fixture.invalid", fullName: "admin" };
    const expired = tokens.SESSION_COOKIE_NAME + "=" + await tokens.createSessionToken(tokenInput, -10);
    assert.equal((await request("/api/auth/me", "GET", undefined, expired)).status, 401);
    const wrongSchool = tokens.SESSION_COOKIE_NAME + "=" + await tokens.createSessionToken({ ...tokenInput, schoolId: "other-school" });
    assert.equal((await request("/api/auth/me", "GET", undefined, wrongSchool)).status, 404);
    const transport = await login("transport@fixture.invalid");
    const other = await login("other@fixture.invalid");
    const external = await login("external@fixture.invalid");
    assert.equal((await login("admin@fixture.invalid", "incorrect")).status, 401);
    assert.equal((await login("inactive@fixture.invalid")).status, 403);
    assert.equal((await request("/api/users")).status, 401);
    assert.equal((await request("/api/users", "GET", undefined, transport.cookie)).status, 403);
    assert.equal((await request("/api/users", "GET", undefined, external.cookie)).status, 401);
    assert.equal((await request("/api/users/parent", "GET", undefined, other.cookie)).status, 404);
    const listed = await request("/api/users", "GET", undefined, admin.cookie);
    assert.equal(listed.status, 200);
    assert.ok(!listed.data.users.some(user => user.id === "other"));
    const registration = { fullName: "Registered fixture", email: "registered@fixture.invalid",
      password: "Fixture-pass-123", confirmPassword: "Fixture-pass-123", role: "parent" };
    assert.equal((await request("/api/auth/register", "POST", registration)).status, 201);
    assert.equal((await request("/api/auth/register", "POST", registration)).status, 409);
    assert.equal((await request("/api/auth/register", "POST", { ...registration, role: "admin" })).status, 403);
    const created = await request("/api/users", "POST", {
      fullName: "Managed fixture", email: "managed@fixture.invalid", password: "Fixture-pass-123", role: "parent",
    }, admin.cookie);
    assert.equal(created.status, 201);
    const id = created.data.user.id;
    assert.equal((await request("/api/users", "POST", {
      fullName: "Duplicate", email: "MANAGED@fixture.invalid", password: "Fixture-pass-123", role: "parent",
    }, admin.cookie)).status, 409);
    assert.equal((await request("/api/users/admin", "PUT", { active: false }, admin.cookie)).status, 400);
    assert.equal((await request("/api/users/" + id, "PUT", { fullName: "Changed fixture", phone: "123" }, admin.cookie)).status, 200);
    const concurrent = await Promise.all([
      request("/api/users/" + id, "PUT", { fullName: "Concurrent fixture" }, admin.cookie),
      request("/api/users/" + id, "PUT", { phone: "456" }, admin.cookie),
    ]);
    assert.ok(concurrent.every(result => result.status === 200));
    const changed = await request("/api/users/" + id, "GET", undefined, admin.cookie);
    assert.equal(changed.data.user.fullName, "Concurrent fixture");
    assert.equal(changed.data.user.phone, "456");
    assert.equal((await request("/api/users/" + id, "PUT", { active: false }, admin.cookie)).status, 200);
    assert.equal((await login("managed@fixture.invalid")).status, 403);
    assert.equal((await request("/api/users/" + id, "PUT", { active: true }, admin.cookie)).status, 200);
    auditConflict = true;
    assert.equal((await request("/api/users/" + id, "PUT", { fullName: "Must roll back", password: "New-fixture-pass" }, admin.cookie)).status, 500);
    auditConflict = false;
    assert.equal((await request("/api/users/" + id, "GET", undefined, admin.cookie)).data.user.fullName, "Concurrent fixture");
    assert.equal((await login("managed@fixture.invalid")).status, 200);
    assert.equal((await request("/api/admin/settings", "POST", {
      currentPassword: "Fixture-pass-123", newPassword: "New-admin-fixture", confirmPassword: "New-admin-fixture",
    }, admin.cookie)).status, 200);
    assert.equal((await login("admin@fixture.invalid")).status, 401);
    assert.equal((await login("admin@fixture.invalid", "New-admin-fixture")).status, 200);
    const passwordRace = await Promise.all([
      request("/api/admin/settings", "POST", {
        currentPassword: "New-admin-fixture", newPassword: "Race-one-fixture", confirmPassword: "Race-one-fixture",
      }, admin.cookie),
      request("/api/admin/settings", "POST", {
        currentPassword: "New-admin-fixture", newPassword: "Race-two-fixture", confirmPassword: "Race-two-fixture",
      }, admin.cookie),
    ]);
    assert.deepEqual(passwordRace.map(result => result.status).sort(), [200, 400]);
    assert.equal((await request("/api/transport/settings", "POST", {
      currentPassword: "Fixture-pass-123", newPassword: "Transport-new-fixture", confirmPassword: "Transport-new-fixture",
    }, transport.cookie)).status, 200);
    assert.equal((await login("transport@fixture.invalid", "Transport-new-fixture")).status, 200);
    const studentInput = {
      name: "Student fixture", studentCode: "QA-001", cls: "4", section: "A", routeId: "route",
      stop: "Fixture Stop", pickupLocation: "Fixture Stop", parentName: "Parent fixture",
      parentPhone: "1098765432", parentUserId: "parent",
    };
    const studentCreated = await request("/api/students", "POST", studentInput, admin.cookie);
    assert.equal(studentCreated.status, 201, JSON.stringify(studentCreated.data));
    const studentId = studentCreated.data.student.id;
    const day=load("lib/db/constants.ts").todayIST();
    await db.exec("reset role");
    await db.query("insert into transport.trips(school_id,id,service_date,shift,route_id,vehicle_id,driver_id,status,source_classification) values($1,'fixture-trip',$2,'AM','route','bus','driver','Completed','demo')",[school,day]);
    await db.query("insert into transport.trip_student_logs(school_id,trip_id,student_id,status,boarded_at,source_classification) values($1,'fixture-trip',$2,'boarded',$3::timestamptz,'demo')",[school,studentId,day+"T02:00:00Z"]);
    await db.query("insert into transport.legacy_attendance(school_id,id,service_date,person_type,source_person_id,status,updated_at,provenance,source_classification,details) values($1,'legacy-driver',$2,'driver','driver','Present',now(),'demo_legacy_history','demo','{}')",[school,day]);
    await db.exec("set role premia_runtime");
    const studentDetail = await request("/api/students/" + studentId, "GET", undefined, admin.cookie);
    assert.equal(studentDetail.status, 200);
    assert.equal(studentDetail.data.student.name, studentInput.name);
    assert.equal((await request("/api/students", "POST", studentInput, admin.cookie)).status, 409);
    assert.equal((await request("/api/students/" + studentId, "GET", undefined, other.cookie)).status, 404);
    const initialWorkspace = (await db.query("select premia_auth.student_workspace($1,$2) as payload", ["admin",school])).rows[0].payload;
    assert.equal((await request("/api/students/" + studentId, "PUT", { name: "Renamed fixture" }, admin.cookie)).status, 200);
    await assert.rejects(db.query("select premia_auth.save_student_workspace($1,$2,$3,'admin_edit',$4::jsonb)",
      ["admin",school,initialWorkspace.version,JSON.stringify({changes:[],histories:[],activities:[]})]), {code:"40001"});
    auditConflict = true;
    assert.equal((await request("/api/students/" + studentId, "PUT", { name:"Must roll back" }, admin.cookie)).status,409);
    auditConflict = false;
    assert.equal((await request("/api/students/" + studentId,"GET",undefined,admin.cookie)).data.student.name,"Renamed fixture");
    assert.equal((await request("/api/transport/students/" + studentId, "PUT", { name: "Forbidden academic edit" }, transport.cookie)).status, 403);
    assert.equal((await request("/api/transport/students/" + studentId, "PUT", { active: false }, transport.cookie)).status, 200);
    const parent = await login("parent@fixture.invalid");
    assert.equal((await request("/api/students", "PATCH", { studentId, lat: 17.3, lng: 78.4, consentRecorded: true }, parent.cookie)).status, 200);
    assert.equal((await request("/api/students/" + studentId, "GET", undefined, admin.cookie)).data.student.lat, 17.3);
    const bulk = await request("/api/students/bulk", "POST", { action: "import", rows: [{
      ...studentInput, name: "Bulk fixture", studentCode: "QA-BULK-1", transport: "Yes",
    }] }, admin.cookie);
    assert.equal(bulk.status, 201, JSON.stringify(bulk.data));
    assert.equal(bulk.data.count, 1);
    const listedStudents = await request("/api/students?q=Bulk", "GET", undefined, admin.cookie);
    assert.equal(listedStudents.data.students.length, 1);
    const csv = "Student Name,Student ID,Class,Section,Parent Name,Parent Phone,Assigned Route,Pickup Point\nFile fixture,QA-FILE-1,4,A,Fixture parent,1098765432,Fixture Route,Fixture Stop";
    const form = new FormData();
    form.set("file",new File([csv],"fixture.csv",{type:"text/csv"}));
    const previewResponse = await fetch(base+"/api/students/bulk",{method:"POST",headers:{cookie:admin.cookie},body:form});
    const preview = await previewResponse.json();
    assert.equal(previewResponse.status,200);
    assert.equal(preview.preview.length,1);
    assert.deepEqual(preview.preview[0].errors,[]);
    const exported = await fetch(base+"/api/students/bulk",{headers:{cookie:admin.cookie}});
    assert.equal(exported.status,200);
    assert.match(exported.headers.get("content-type"),/spreadsheet/);
    const book = require("xlsx").read(Buffer.from(await exported.arrayBuffer()),{type:"buffer"});
    assert.equal(require("xlsx").utils.sheet_to_json(book.Sheets.Students).length,2);
    const attendanceUrl="/api/attendance/management";
    const attendanceFilter="?from="+day+"&to="+day;
    const teacher=await request(attendanceUrl,"POST",{
      action:"addTeacher",fullName:"Fixture teacher",teacherCode:"T-QA-1",routeId:"route",
    },admin.cookie);
    assert.equal(teacher.status,201,JSON.stringify(teacher.data));
    const teacherId=teacher.data.teacher.id;
    const teacherInput={kind:"teacher",date:day,status:"Present",personIds:[teacherId],checkIn:"08:00",checkOut:"15:00",remarks:"Fixture"};
    const teacherMarked=await request(attendanceUrl,"POST",teacherInput,admin.cookie);
    assert.equal(teacherMarked.status,200,JSON.stringify(teacherMarked.data));
    const attendanceId=teacherMarked.data.records[0].id;
    const teacherUpdated=await request(attendanceUrl,"POST",{...teacherInput,status:"Late"},admin.cookie);
    assert.equal(teacherUpdated.status,200,JSON.stringify(teacherUpdated.data));
    assert.equal(teacherUpdated.data.records[0].id,attendanceId);
    assert.equal((await request(attendanceUrl+attendanceFilter+"&kind=teacher","GET",undefined,admin.cookie)).data.rows.length,1);
    assert.equal((await request(attendanceUrl,"POST",{kind:"driver",date:day,status:"Present",personIds:["driver"]},transport.cookie)).status,200);
    const studentAttendance=await request(attendanceUrl+attendanceFilter+"&kind=student&cls=4","GET",undefined,admin.cookie);
    assert.equal(studentAttendance.status,200);
    assert.equal(studentAttendance.data.rows.length,1);
    assert.equal(studentAttendance.data.rows[0].person.id,studentId);
    assert.equal(studentAttendance.data.rows[0].checkIn,"07:30");
    const days=await request("/api/attendance/student/"+studentId+attendanceFilter,"GET",undefined,admin.cookie);
    assert.equal(days.status,200);
    assert.equal(days.data.summary.present,1);
    assert.equal((await request(attendanceUrl,"POST",{kind:"student",date:day,status:"Present",personIds:[studentId]},admin.cookie)).status,403);
    assert.equal((await request(attendanceUrl+attendanceFilter,"GET",undefined,parent.cookie)).status,403);
    assert.equal((await request(attendanceUrl+attendanceFilter,"GET",undefined,other.cookie)).data.rows.length,0);
    assert.equal((await request(attendanceUrl+"?kind=teacher&id="+attendanceId,"DELETE",undefined,admin.cookie)).status,200);
    assert.equal((await request(attendanceUrl+attendanceFilter+"&kind=teacher","GET",undefined,admin.cookie)).data.rows.length,0);
    assert.equal((await request(attendanceUrl,"POST",{action:"endTeacherTransport",teacherId},admin.cookie)).status,200);
    assert.equal((await request(attendanceUrl,"POST",{action:"assignTeacher",fullName:"Fixture teacher",teacherCode:"T-QA-1",routeId:"route"},admin.cookie)).status,201);
    assert.equal((await request("/api/students/" + studentId, "DELETE", undefined, admin.cookie)).status, 200);
    assert.equal((await request("/api/students/" + studentId, "GET", undefined, admin.cookie)).status, 404);
    assert.equal((await request("/api/users/" + id, "DELETE", undefined, admin.cookie)).status, 200);
    assert.equal((await login("managed@fixture.invalid")).status, 401);
    const logout = await request("/api/auth/logout", "POST", {}, admin.cookie);
    assert.equal(logout.status, 200);
    await db.exec("reset role");
    const archived = await db.query("select details->>'registryArchived' as archived,source_classification from transport.students where id=$1",[studentId]);
    assert.equal(archived.rows[0].archived,"true");
    assert.equal(archived.rows[0].source_classification,"demo");
    const states = await db.query("select id from transport.student_transport_states where student_id=$1",[studentId]);
    assert.equal(states.rows[0].id,initialWorkspace.states[0].id);
    assert.equal((await db.query("select count(*)::int as n from transport.student_transport_events where student_id=$1",[studentId])).rows[0].n,2);
    assert.equal(jsonAccess,0);
    console.log(JSON.stringify({
      httpRequests: assertions, databaseRole: "premia_runtime", database: "isolated PGlite PostgreSQL",
      networkBridge: "Node HTTP forwarding to actual Next.js route exports",
      persistenceAdapter: "pg query adapter replaced by PGlite query transport; real SQL executed",
      hostedConnections: 0, productionRowsChanged: 0, jsonAccess,
      concurrencyScope: "parallel HTTP requests on one PostgreSQL worker; multiple-backend race test pending",
      binaryHttpRequests:2,studentHistory:"preserved across edits and logical removal",studentRollback:"passed",
    }, null, 2));
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await db.close();
    if (previousFlag === undefined) delete process.env.PREMIA_ACCOUNT_STORE;
    else process.env.PREMIA_ACCOUNT_STORE = previousFlag;
    if (previousDataFlag === undefined) delete process.env.PREMIA_DATA_STORE;
    else process.env.PREMIA_DATA_STORE = previousDataFlag;
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
