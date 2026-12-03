import { FIXED_ROUTES_MESSAGE } from "@/lib/db/student-routes";
import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, readDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const routes = db.routes.map((r) => {
    const veh = db.vehicles.find((v) => v.id === r.vehicleId) || null;
    const drv = db.drivers.find((d) => d.id === (r.driverId || veh?.driverId)) || null;
    const studentCount = db.students.filter((s) => s.active && s.routeId === r.id).length;
    return {
      ...r,
      active: r.active !== false,
      startLocation: r.startLocation || r.stops[0]?.name || "",
      endLocation: r.endLocation || db.school.name,
      driverId: drv?.id || null,
      driverName: drv?.name || null,
      vehicleRegNo: veh?.regNo || null,
      studentCount,
    };
  });
  return jsonOk(req, { routes });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "save_route");

  if (action === "save_requirements") {
    if (auth.user.role !== "admin") {
      return jsonErr(req, "Forbidden: only the School Admin can update default routing requirements.", 403);
    }
    const reqs = body.routingReq || {};
    const updated = (await mutateDb((db) => {
      db.school.routingReq = {
        ...db.school.routingReq,
        ...reqs,
      };
      return db.school.routingReq;
    }));
    return jsonOk(req, { routingReq: updated, message: "Saved routing requirements for The Premia Academy" });
  }

  const routeId = body.id ? String(body.id) : null;
  if (!routeId) return jsonErr(req, FIXED_ROUTES_MESSAGE, 409);
  const vehicleId = body.vehicleId ? String(body.vehicleId) : null;
  const driverId = body.driverId ? String(body.driverId) : null;
  const startLocation = typeof body.startLocation === "string" ? body.startLocation.trim() : undefined;
  const endLocation = typeof body.endLocation === "string" ? body.endLocation.trim() : undefined;
  const additionalPassengers = Number(body.additionalPassengers ?? 0);
  const stops = Array.isArray(body.stops) ? body.stops : [];

  const res = (await mutateDb((db) => {
    const cleanStops = stops.map((s: Record<string, unknown>, i: number) => ({
      id: typeof s.id === "string" && s.id ? s.id : `stp-${crypto.randomUUID().slice(0, 6)}`,
      name: String(s.name || `Stop ${i + 1}`).trim(),
      time: String(s.time || "07:00"),
      pmTime: String(s.pmTime || "15:45"),
      lat: Number(s.lat ?? 0),
      lng: Number(s.lng ?? 0),
    }));

    const existing = db.routes.find((r) => r.id === routeId);
    if (!existing) return null;
    existing.vehicleId = vehicleId;
    if (body.driverId !== undefined) existing.driverId = driverId;
    if (startLocation !== undefined) existing.startLocation = startLocation;
    if (endLocation !== undefined) existing.endLocation = endLocation;
    existing.additionalPassengers = additionalPassengers;
    if (cleanStops.length > 0) existing.stops = cleanStops;
    pushActivity(db, {
      type: "route_updated",
      title: "Route updated",
      description: `${existing.name} (${existing.stops.length} stops)`,
      actor: auth.user.fullName,
    });
    return existing;
  }));

  if (!res) return jsonErr(req, "Route not found", 404);
  return jsonOk(req, { route: res, message: `Saved ${res.name}` });
}
