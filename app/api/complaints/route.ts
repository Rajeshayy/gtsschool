import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, mutateDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["parent", "driver", "admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const about = (["Bus", "Driver", "Attendant", "Timing", "Other"].includes(body.about) ? body.about : "Bus") as
    | "Bus"
    | "Driver"
    | "Attendant"
    | "Timing"
    | "Other";
  const category = String(body.category || "Other").trim();
  const description = String(body.description || "").trim();
  const studentId = body.studentId ? String(body.studentId) : null;
  const vehicleId = body.vehicleId ? String(body.vehicleId) : null;
  const severity = body.severity === "High" || category.toLowerCase().includes("speed") || category.toLowerCase().includes("safety") ? "High" : "Normal";

  if (!description) return jsonErr(req, "Please enter complaint details.");

  const roleLabel =
    auth.user.role === "parent"
      ? "Parent"
      : auth.user.role === "driver"
      ? "Driver"
      : auth.user.role === "admin"
      ? "School admin"
      : "Transport manager";

  const res = (await mutateDb((db) => {
    const st = studentId ? db.students.find((s) => s.id === studentId) : null;
    const rt = st?.routeId ? db.routes.find((r) => r.id === st.routeId) : null;
    const vId = vehicleId || rt?.vehicleId || null;
    const vh = vId ? db.vehicles.find((v) => v.id === vId) : null;

    const complaint = {
      id: `cmp-${crypto.randomUUID().slice(0, 8)}`,
      schoolId: PREMIA_SCHOOL_ID,
      at: new Date().toISOString(),
      role: roleLabel,
      raisedByUserId: auth.user.id,
      raisedByName: auth.user.fullName,
      raisedByPhone: auth.user.phone || "",
      about,
      category,
      description,
      vehicleId: vId,
      driverId: vh?.driverId ?? null,
      routeId: rt?.id ?? null,
      studentId,
      severity: severity as "High" | "Normal",
      status: "Open" as const,
      notes: [],
    };
    db.complaints.unshift(complaint);
    return { complaint };
  }));

  return jsonOk(req, res, 201);
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "");
  const status = body.status as "Open" | "In progress" | "Resolved" | undefined;
  const noteText = typeof body.note === "string" ? body.note.trim() : "";
  const assignee = typeof body.assignee === "string" ? body.assignee.trim() : undefined;

  if (!id) return jsonErr(req, "Complaint id is required");

  const res = (await mutateDb((db) => {
    const c = db.complaints.find((x) => x.id === id);
    if (!c) return null;
    if (status && ["Open", "In progress", "Resolved"].includes(status)) {
      c.status = status;
      if (status === "Resolved" && !c.resolvedAt) {
        c.resolvedAt = new Date().toISOString();
      }
    }
    if (assignee !== undefined) c.assignee = assignee;
    if (noteText) {
      c.notes.push({
        at: new Date().toISOString(),
        by: auth.user.fullName,
        text: noteText,
      });
    }
    return c;
  }));

  if (!res) return jsonErr(req, "Complaint not found", 404);
  return jsonOk(req, { complaint: res });
}
