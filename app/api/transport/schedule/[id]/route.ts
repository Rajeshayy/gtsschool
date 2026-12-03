import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity } from "@/lib/db";
import { TRANSPORT_ALLOWED_ROLES } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const res = (await mutateDb((db) => {
    const item = (db.schedules || []).find((s) => s.id === id);
    if (!item) return { error: "Schedule not found", status: 404 };

    if (typeof body.routeId === "string" && body.routeId) item.routeId = body.routeId;
    if (body.vehicleId !== undefined) item.vehicleId = body.vehicleId ? String(body.vehicleId) : null;
    if (body.driverId !== undefined) item.driverId = body.driverId ? String(body.driverId) : null;
    if (["AM", "PM", "Special"].includes(body.tripType)) item.tripType = body.tripType;
    if (typeof body.departureTime === "string") item.departureTime = body.departureTime;
    if (typeof body.expectedArrival === "string") item.expectedArrival = body.expectedArrival;
    if (Array.isArray(body.daysOfOperation)) item.daysOfOperation = body.daysOfOperation.map(String);
    if (body.active !== undefined) item.active = Boolean(body.active);
    if (typeof body.notes === "string") item.notes = body.notes.trim();

    pushActivity(db, {
      type: "schedule_updated",
      title: "Schedule updated",
      description: `Schedule ${item.tripType} (${item.departureTime}) updated`,
      actor: auth.user.fullName,
    });
    return { schedule: item };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { schedule: res.schedule, message: "Schedule updated" });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const ok = (await mutateDb((db) => {
    if (!db.schedules) return false;
    const idx = db.schedules.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    db.schedules.splice(idx, 1);
    pushActivity(db, {
      type: "schedule_updated",
      title: "Schedule removed",
      description: `Removed schedule ${id}`,
      actor: auth.user.fullName,
    });
    return true;
  }));

  if (!ok) return jsonErr(req, "Schedule not found", 404);
  return jsonOk(req, { message: "Schedule removed" });
}
