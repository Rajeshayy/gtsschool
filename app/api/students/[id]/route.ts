import { readStudentWorkspace, mutateStudentWorkspace, withStudentStorageErrors } from "@/lib/db/student-workspace";
import { validateStudentPickup } from "@/lib/transport/student-pickup";
import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { pushActivity } from "@/lib/db";
import { nextStudentCode } from "@/lib/transport/student-import";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

async function GETHandler(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const db = (await readStudentWorkspace(auth.user));
  const idx = db.students.findIndex((s) => s.id === id);
  if (idx === -1) return jsonErr(req, "Student not found", 404);

  const st = db.students[idx];
  const rt = db.routes.find((r) => r.id === st.routeId) || null;
  const parentUser = st.parentUserId
    ? db.users.find((u) => u.id === st.parentUserId) || null
    : null;

  return jsonOk(req, {
    student: {
      ...st,
      studentCode: st.studentCode || `PA-2026-${String(idx + 1).padStart(3, "0")}`,
      section: st.section || (st.cls.split(" ")[1] || ""),
      pickupLocation: st.pickupLocation || st.stop || "",
      routeName: rt?.name || null,
      parentEmail: parentUser?.email || null,
    },
  });
}

async function PUTHandler(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const res = await mutateStudentWorkspace(auth.user, "admin_edit", (db) => {
    const st = db.students.find((s) => s.id === id);
    if (!st) return { error: "Student not found", status: 404 };
    const requestedCode = body.studentCode === undefined ? undefined : String(body.studentCode || "").trim();
    if (requestedCode && db.students.some(s => s.id !== id && s.schoolId === st.schoolId &&
      s.studentCode?.trim().toUpperCase() === requestedCode.toUpperCase())) {
      return { error: "Student ID already exists.", status: 409 };
    }
    if (body.routeId !== undefined || body.pickupLocation !== undefined || body.stop !== undefined) {
      const routeId = body.routeId !== undefined ? (body.routeId ? String(body.routeId).trim() : null) : st.routeId;
      const pickupLocation = body.pickupLocation !== undefined ? String(body.pickupLocation || "").trim() : body.stop !== undefined ? String(body.stop || "").trim() : (st.pickupLocation || st.stop);
      const stop = body.stop !== undefined ? String(body.stop || "").trim() : pickupLocation;
      const pickupError = validateStudentPickup(db.routes, routeId, pickupLocation, stop);
      if (pickupError) return { error: pickupError, status: 400 };
    }


    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) return { error: "Student name cannot be empty", status: 400 };
      st.name = name;
    }
    if (requestedCode !== undefined) st.studentCode = requestedCode || st.studentCode || nextStudentCode(db.students);
    if (body.cls !== undefined) st.cls = String(body.cls).trim();
    if (body.section !== undefined) st.section = String(body.section).trim();
    if (body.routeId !== undefined) st.routeId = body.routeId ? String(body.routeId) : null;
    if (body.pickupLocation !== undefined) {
      const loc = String(body.pickupLocation).trim();
      st.pickupLocation = loc;
      if (body.stop === undefined) st.stop = loc;
    }
    if (body.stop !== undefined) {
      st.stop = String(body.stop).trim();
      if (body.pickupLocation === undefined) st.pickupLocation = st.stop;
    }
    if (body.address !== undefined) st.address = String(body.address).trim();
    if (body.parentUserId !== undefined) {
      st.parentUserId = body.parentUserId ? String(body.parentUserId) : undefined;
      if (st.parentUserId) {
        const pu = db.users.find((u) => u.id === st.parentUserId && u.role === "parent");
        if (pu) {
          if (body.parentName === undefined) st.parentName = pu.fullName;
          if (body.parentPhone === undefined && pu.phone) st.parentPhone = pu.phone;
        }
      }
    }
    if (body.parentName !== undefined) st.parentName = String(body.parentName).trim();
    if (body.parentPhone !== undefined) st.parentPhone = String(body.parentPhone).trim();
    if (body.rfid !== undefined) st.rfid = String(body.rfid).trim().toUpperCase();
    if (body.rfidStatus !== undefined) st.rfidStatus = body.rfidStatus;
    if (body.active !== undefined) st.active = Boolean(body.active);

    pushActivity(db, {
      type: "student_updated",
      title: "Student updated",
      description: `${st.name} transport profile updated`,
      actor: auth.user.fullName,
    });

    return { student: st };
  });

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { student: res.student, message: `Updated ${res.student.name}` });
}

async function DELETEHandler(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const res = await mutateStudentWorkspace(auth.user, "delete", (db) => {
    const idx = db.students.findIndex((s) => s.id === id);
    if (idx === -1) return { error: "Student not found", status: 404 };
    const [removed] = db.students.splice(idx, 1);
    pushActivity(db, {
      type: "student_updated",
      title: "Student removed",
      description: `${removed.name} removed from transport roster`,
      actor: auth.user.fullName,
    });
    return { removed };
  });

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { message: `Removed student ${res.removed.name}` });
}

export const GET = withStudentStorageErrors(GETHandler);
export const PUT = withStudentStorageErrors(PUTHandler);
export const DELETE = withStudentStorageErrors(DELETEHandler);
