import { mutateStudentWorkspace, withStudentStorageErrors } from "@/lib/db/student-workspace";
import { validateStudentPickup } from "@/lib/transport/student-pickup";
import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { pushActivity } from "@/lib/db";
import { TRANSPORT_ALLOWED_ROLES } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

/** Transport Admin can update ONLY transport assignment fields — never academic fields (name/class/studentCode). */
async function PUTHandler(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  if (
    auth.user.role === "transport_admin" &&
    (body.name !== undefined || body.cls !== undefined || body.studentCode !== undefined)
  ) {
    return jsonErr(
      req,
      "Forbidden: Transport Admin cannot modify academic student profile fields (Name, Class, Student ID).",
      403
    );
  }

  const res = await mutateStudentWorkspace(auth.user, "transport_edit", (db) => {
    const st = db.students.find((s) => s.id === id && s.schoolId === auth.user.schoolId && (auth.user.role === "admin" || Boolean(s.routeId)));
    if (!st) return { error: "Student not found", status: 404 };
    if (body.routeId !== undefined || body.pickupStop !== undefined || body.dropStop !== undefined) {
      const routeId = body.routeId !== undefined ? (body.routeId ? String(body.routeId) : null) : st.routeId;
      const pickup = body.pickupStop !== undefined ? String(body.pickupStop).trim() : st.pickupLocation || st.stop;
      const drop = body.dropStop !== undefined ? String(body.dropStop).trim() : st.dropStop || pickup;
      const routes = db.routes.filter(route => route.schoolId === auth.user.schoolId && route.active !== false);
      if (routeId && !routes.some(route => route.id === routeId)) return { error: "Route not found in this school.", status: 404 };
      const pickupError = validateStudentPickup(routes, routeId, pickup);
      const dropError = validateStudentPickup(routes, routeId, drop);
      if (pickupError || dropError) return { error: pickupError || dropError || "Invalid stop", status: 400 };
    }


    if (body.routeId !== undefined) {
      const nextRouteId = body.routeId ? String(body.routeId) : null;
      if (nextRouteId && !db.routes.some((r) => r.id === nextRouteId)) {
        return { error: "Selected route not found", status: 404 };
      }
      st.routeId = nextRouteId;
    }

    if (body.pickupStop !== undefined) {
      const p = String(body.pickupStop).trim();
      st.pickupLocation = p;
      st.stop = p;
    }

    if (body.dropStop !== undefined) {
      st.dropStop = String(body.dropStop).trim();
    }

    if (body.active !== undefined) {
      st.active = Boolean(body.active);
    }

    const rt = db.routes.find((r) => r.id === st.routeId) || null;
    pushActivity(db, {
      type: "student_updated",
      title: "Student transport updated",
      description: `${st.name} -> ${rt?.name || "Unassigned"} (${st.pickupLocation || st.stop || "No stop"}, ${st.active ? "Active" : "Inactive"})`,
      actor: auth.user.fullName,
    });

    return {
      student: {
        id: st.id,
        studentCode: st.studentCode || st.id,
        name: st.name,
        cls: st.cls,
        routeId: st.routeId,
        routeName: rt?.name || null,
        pickupStop: st.pickupLocation || st.stop || "",
        dropStop: st.dropStop || st.pickupLocation || st.stop || "",
        active: st.active,
      },
    };
  });

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, {
    student: res.student,
    message: `Updated transport assignment for ${res.student.name}`,
  });
}

export const PUT = withStudentStorageErrors(PUTHandler);
