import { readStudentWorkspace, withStudentStorageErrors } from "@/lib/db/student-workspace";
import { findStudentRoute, matchesStudentRoute, studentMatchesText } from "@/lib/transport/student-import";
import { routePickupNames } from "@/lib/transport/student-pickup";
import { type NextRequest } from "next/server";
import { POST as createStudent } from "@/app/api/students/route";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";

import { TRANSPORT_ALLOWED_ROLES } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

/** Transport-only view of students: exposes ID, Name, Class (read-only) and editable transport assignment fields. */
async function GETHandler(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readStudentWorkspace(auth.user));
  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const routeFilter = req.nextUrl.searchParams.get("routeId") || "all";
  const routes = db.routes.filter(r => r.schoolId === auth.user.schoolId && r.active !== false);
  const searchedRoute = findStudentRoute(routes, q);
  const routesById = new Map(routes.map(route => [route.id, route]));
  const statusFilter = req.nextUrl.searchParams.get("status") || "all";

  const students = db.students
    .filter(s => s.schoolId === auth.user.schoolId && (auth.user.role === "admin" || Boolean(s.routeId && routesById.has(s.routeId))))
    .map((s, idx) => {
      const route = s.routeId ? routesById.get(s.routeId) : undefined;
      return {
        id: s.id,
        studentCode: s.studentCode || `PA-2026-${String(idx + 1).padStart(3, "0")}`,
        name: s.name,
        cls: s.cls,
        section: s.section,
        routeId: s.routeId,
        routeName: route?.name || null,
        pickupStop: s.pickupLocation || s.stop || "",
        dropStop: s.dropStop || s.pickupLocation || s.stop || "",
        active: s.active,
      };
    })
    .filter((s) => {
      if (!matchesStudentRoute(s.routeId, routeFilter)) return false;
      if (statusFilter === "active" && !s.active) return false;
      if (statusFilter === "inactive" && s.active) return false;
      if (searchedRoute) return s.routeId === searchedRoute.id;
      return studentMatchesText({ ...s, pickupLocation: s.pickupStop }, q) ||
        s.dropStop.toLowerCase().includes(q);
    });

  return jsonOk(req, {
    students,
    routes: routes.map((r) => ({
      id: r.id,
      name: r.name,
      routeNo: r.routeNo,
      routeCode: r.routeCode,
      stops: routePickupNames(r),
    })),
  });
}

// Use the shared student registry so new records appear in every authorized directory.
async function POSTHandler(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;
  if (auth.user.role === "transport_admin") {
    const body = await req.clone().json().catch(() => null);
    if (!(await readStudentWorkspace(auth.user)).routes.some(route => route.id === body?.routeId && route.schoolId === auth.user.schoolId && route.active !== false)) return jsonErr(req, "Select an active school transport route.");
  }
  return createStudent(req);
}

export const GET = withStudentStorageErrors(GETHandler);
export const POST = withStudentStorageErrors(POSTHandler);
