import { readStudentWorkspace, mutateStudentWorkspace, withStudentStorageErrors } from "@/lib/db/student-workspace";
import { read, utils } from "xlsx";
import { importStudentRows } from "@/lib/transport/student-import-store";
import { validateStudentPickup } from "@/lib/transport/student-pickup";
import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { pushActivity } from "@/lib/db";
import { findStudentRoute, matchesStudentRoute, nextStudentCode, rowsFromSheet, STUDENT_FILE_LIMIT, STUDENT_IMPORT_LIMIT, studentMatchesText } from "@/lib/transport/student-import";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function normPhone(p?: string | null): string {
  return (p || "").replace(/\D/g, "").slice(-10);
}

async function GETHandler(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const db = (await readStudentWorkspace(auth.user));
  const routeFilter = req.nextUrl.searchParams.get("routeId") || "all";
  const query = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const routes = db.routes.filter(r => r.schoolId === auth.user.schoolId);
  const exactRoute = findStudentRoute(routes, query, route => db.vehicles.find(vehicle => vehicle.id === route.vehicleId)?.regNo);
  const students = db.students.flatMap((s) => {
    if (s.schoolId !== auth.user.schoolId || !matchesStudentRoute(s.routeId, routeFilter)) return [];
    const rt = routes.find(r => r.id === s.routeId);
    const student = {
      ...s,
      section: s.section || (s.cls.split(" ")[1] || ""),
      pickupLocation: s.pickupLocation || s.stop || "",
      routeName: rt?.name || null,
      routeCode: rt?.routeCode || "",
    };
    return (exactRoute ? s.routeId === exactRoute.id : studentMatchesText(student, query)) ? [student] : [];
  });
  return jsonOk(req, { students, schoolId: auth.user.schoolId });
}

async function POSTHandler(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops", "transport_admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "add");

  if (action === "import_csv") {
    const csv = typeof body.csv === "string" ? body.csv : "";
    if (!csv.trim() || Buffer.byteLength(csv) > STUDENT_FILE_LIMIT) return jsonErr(req, "Enter CSV data up to 10 MB.");
    let rows;
    try {
      const book = read(csv, { type: "string", FS: ",", raw: true, sheetRows: STUDENT_IMPORT_LIMIT + 12 });
      const cells = utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1, raw: false, defval: "", blankrows: false });
      rows = rowsFromSheet(cells, "");
    } catch {
      return jsonErr(req, "The CSV file could not be read.");
    }
    if (!rows?.length || rows.length > STUDENT_IMPORT_LIMIT) return jsonErr(req, "Use recognized headers and 1 to 500 student rows.");
    for (const row of rows) {
      const legacyClass = row.cls.match(/^(.+?)\s+([A-Za-z])$/);
      if (!row.section && legacyClass) [, row.cls, row.section] = legacyClass;
    }
    const result = await importStudentRows(auth.user, rows);
    return jsonOk(req, { ...result, message: `Imported ${result.totals.imported} · Skipped ${result.totals.skipped} · Duplicate ${result.totals.duplicate} · Failed ${result.totals.failed}` },
      result.count ? 201 : 200);
  }

  const name = String(body.name || "").trim();
  const studentCode = String(body.studentCode || "").trim();
  const cls = String(body.cls || "").trim();
  const section = String(body.section || "").trim();
  const routeId = body.routeId ? String(body.routeId) : null;
  const pickupLocation = String(body.pickupLocation || body.stop || "").trim();
  const stop = String(body.stop || pickupLocation || "").trim();
  const address = String(body.address || "").trim();
  let parentUserId = body.parentUserId ? String(body.parentUserId) : undefined;
  let parentName = String(body.parentName || "").trim();
  let parentPhone = String(body.parentPhone || "").trim();
  const active = body.active !== undefined ? Boolean(body.active) : true;

  if (parentUserId && (!parentName || !parentPhone)) {
    const dbSnap = (await readStudentWorkspace(auth.user));
    const pUser = dbSnap.users.find((u) => u.id === parentUserId && u.role === "parent" && u.schoolId === auth.user.schoolId);
    if (pUser) {
      if (!parentName) parentName = pUser.fullName;
      if (!parentPhone) parentPhone = pUser.phone || "";
    }
  }

  if (!name || !parentName || (!parentPhone && !parentUserId)) {
    return jsonErr(req, "Student name, parent name, and parent phone (or linked parent) are required.");
  }

  const availableRoutes = (await readStudentWorkspace(auth.user)).routes.filter(route => route.schoolId === auth.user.schoolId && route.active !== false);
  if (auth.user.role === "transport_admin" && !availableRoutes.some(route => route.id === routeId)) {
    return jsonErr(req, "Select an active school transport route.");
  }
  const pickupError = validateStudentPickup(availableRoutes, routeId, pickupLocation, stop);
  if (pickupError) return jsonErr(req, pickupError);

  const student = await mutateStudentWorkspace(auth.user, "add", (db) => {
    if (studentCode && db.students.some(s => s.schoolId === auth.user.schoolId && s.studentCode?.trim().toUpperCase() === studentCode.toUpperCase())) {
      return null;
    }
    if (!parentUserId && normPhone(parentPhone).length === 10) {
      const matched = db.users.find(
        (u) => u.role === "parent" && u.schoolId === auth.user.schoolId && normPhone(u.phone) === normPhone(parentPhone)
      );
      if (matched) parentUserId = matched.id;
    }

    const code = studentCode || nextStudentCode(db.students);
    const st = {
      id: `stu-${crypto.randomUUID().slice(0, 8)}`,
      schoolId: auth.user.schoolId,
      studentCode: code,
      name,
      cls,
      section: section || undefined,
      routeId,
      stop,
      pickupLocation: pickupLocation || stop || undefined,
      address,
      parentUserId,
      parentName,
      parentPhone,
      rfid: body.rfid ? String(body.rfid).toUpperCase() : `E2003412${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
      rfidStatus: "Active" as const,
      lat: body.lat != null ? Number(body.lat) : null,
      lng: body.lng != null ? Number(body.lng) : null,
      locSource: body.lat != null ? "Entered by office" : undefined,
      consentRecorded: Boolean(body.consentRecorded ?? true),
      consentAt: new Date().toISOString(),
      active,
    };
    db.students.push(st);
    pushActivity(db, {
      type: "student_added",
      title: "Student registered",
      description: `${st.name}${st.cls ? ` (${st.cls})` : ""} added to transport`,
      actor: auth.user.fullName,
    });
    return st;
  });

  if (!student) return jsonErr(req, "Student ID already exists.", 409);
  const result = auth.user.role === "transport_admin" ? {
    id: student.id, studentCode: student.studentCode, name: student.name, cls: student.cls, section: student.section,
    routeId: student.routeId, pickupStop: student.pickupLocation, active: student.active,
  } : student;
  return jsonOk(req, { student: result, message: `Added student ${student.name}` }, 201);
}

async function PATCHHandler(req: NextRequest) {
  const auth = await requireRole(req, ["parent", "admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const studentId = String(body.studentId || "");
  if (!studentId) return jsonErr(req, "studentId is required");

  const res = await mutateStudentWorkspace(auth.user, "location", (db) => {
    const st = db.students.find((s) => s.id === studentId);
    if (!st) return { error: "Student not found", status: 404 };

    if (auth.user.role === "parent") {
      const up = normPhone(auth.user.phone);
      const isOwn = st.parentUserId === auth.user.id || (up.length === 10 && normPhone(st.parentPhone) === up);
      if (!isOwn) return { error: "Forbidden: can only update your own child's location/consent.", status: 403 };
    }

    if (auth.user.role !== "parent" && body.routeId &&
        !db.routes.some(route => route.id === String(body.routeId) && route.schoolId === st.schoolId)) {
      return { error: "Selected route not found.", status: 400 };
    }

    if (body.lat != null && body.lng != null) {
      st.lat = Number(body.lat);
      st.lng = Number(body.lng);
      st.locSource = auth.user.role === "parent" ? "Parent phone GPS" : "Office map pin";
    }
    if (body.consentRecorded !== undefined) {
      st.consentRecorded = Boolean(body.consentRecorded);
      if (st.consentRecorded) st.consentAt = new Date().toISOString();
    }
    if (auth.user.role !== "parent") {
      if (body.routeId !== undefined) st.routeId = body.routeId ? String(body.routeId) : null;
      if (body.stop !== undefined) st.stop = String(body.stop);
      if (body.cls !== undefined) st.cls = String(body.cls);
      if (body.address !== undefined) st.address = String(body.address);
    }
    return { student: st };
  });

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, res);
}

export const GET = withStudentStorageErrors(GETHandler);
export const POST = withStudentStorageErrors(POSTHandler);
export const PATCH = withStudentStorageErrors(PATCHHandler);
