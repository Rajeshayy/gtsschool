import { isMapCoordinate } from "@/lib/transport/live-tracking";
import { FIXED_ROUTES_MESSAGE } from "@/lib/db/student-routes";
import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import {
  isDriverLicenseExpired,
  mutateDb,
  pushActivity,
  pushNotification,
  readDb,
  resolveVehicleStatus,
} from "@/lib/db";
import { TRANSPORT_ALLOWED_ROLES, enrichRoute } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const db = (await readDb());
  const rt = db.routes.find((r) => r.id === id && r.schoolId === auth.user.schoolId);
  if (!rt) return jsonErr(req, "Route not found", 404);

  const students = db.students
    .filter((s) => s.routeId === id && s.schoolId === auth.user.schoolId)
    .map((s) => ({ id: s.id, name: s.name, cls: s.cls, stop: s.stop, active: s.active }));

  return jsonOk(req, { route: enrichRoute(rt, db), students });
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
    const rt = db.routes.find((r) => r.id === id && r.schoolId === auth.user.schoolId);
    if (!rt) return { error: "Route not found", status: 404 };

    const nextVehicleId =
      body.vehicleId !== undefined
        ? body.vehicleId
          ? String(body.vehicleId)
          : null
        : rt.vehicleId;
    const nextDriverId =
      body.driverId !== undefined
        ? body.driverId
          ? String(body.driverId)
          : null
        : rt.driverId || null;

    if (nextDriverId && nextVehicleId) {
      const veh = db.vehicles.find((v) => v.id === nextVehicleId);
      const drv = db.drivers.find((d) => d.id === nextDriverId);
      if (
        veh &&
        drv &&
        (resolveVehicleStatus(veh) === "Active" || resolveVehicleStatus(veh) === "In Service") &&
        isDriverLicenseExpired(drv.licenceExpiry)
      ) {
        return {
          error: `Cannot pair driver ${drv.name} with active bus ${veh.regNo} — license expired on ${drv.licenceExpiry}.`,
          status: 400,
        };
      }
    }

    if (body.geometry !== undefined) {
      if (!Array.isArray(body.geometry) || body.geometry.length === 1 || body.geometry.length > 5000 ||
          body.geometry.some((point: unknown) => !point || typeof point !== "object" ||
            !isMapCoordinate(point as { lat: number; lng: number }))) {
        return { error: "Provide between two and 5,000 valid route coordinates, or clear the path.", status: 400 };
      }
    }
    if (nextVehicleId && !db.vehicles.some(vehicle => vehicle.id === nextVehicleId && vehicle.schoolId === auth.user.schoolId) ||
        nextDriverId && !db.drivers.some(driver => driver.id === nextDriverId && driver.schoolId === auth.user.schoolId)) {
      return { error: "Select an assigned bus and driver from the current school.", status: 400 };
    }
    if (body.geometry !== undefined) rt.geometry = body.geometry.map(({ lat, lng }: { lat: number; lng: number }) => ({ lat, lng }));
    if (typeof body.routeCode === "string" && body.routeCode.trim()) {
      rt.routeCode = body.routeCode.trim().toUpperCase();
    }
    if (typeof body.startLocation === "string") rt.startLocation = body.startLocation.trim();
    if (typeof body.startPoint === "string") rt.startLocation = body.startPoint.trim();
    if (typeof body.endLocation === "string") rt.endLocation = body.endLocation.trim();
    if (typeof body.endPoint === "string") rt.endLocation = body.endPoint.trim();
    if (body.estimatedDistanceKm != null) {
      rt.estimatedDistanceKm = Number(body.estimatedDistanceKm);
    }
    if (body.estimatedDurationMin != null) {
      rt.estimatedDurationMin = Number(body.estimatedDurationMin);
    }

    if (Array.isArray(body.stops)) {
      const previous = new Map(rt.stops.map(stop => [stop.id, stop]));
      rt.stops = body.stops.map((s: Record<string, unknown>, idx: number) => ({
        id: typeof s.id === "string" && s.id ? s.id : `stp-${crypto.randomUUID().slice(0, 6)}`,
        name: String(s.name || `Stop ${idx + 1}`).trim(),
        time: String(s.time || "07:05"),
        pmTime: String(s.pmTime || "15:45"),
        coordinatesVerified: typeof s.coordinatesVerified === "boolean" ? s.coordinatesVerified : previous.get(String(s.id))?.coordinatesVerified ||
          (typeof s.lat === "number" && typeof s.lng === "number" && s.lat !== 0 && s.lng !== 0 &&
            (previous.get(String(s.id))?.lat !== s.lat || previous.get(String(s.id))?.lng !== s.lng)) || undefined,
        lat: Number.isFinite(s.lat) && Math.abs(Number(s.lat)) <= 90 ? Number(s.lat) : 0,
        lng: Number.isFinite(s.lng) && Math.abs(Number(s.lng)) <= 180 ? Number(s.lng) : 0,
      }));
    }

    if (body.vehicleId !== undefined) {
      db.vehicles.forEach((v) => {
        if (v.routeId === rt.id) v.routeId = null;
      });
      rt.vehicleId = nextVehicleId;
      if (nextVehicleId) {
        const veh = db.vehicles.find((v) => v.id === nextVehicleId);
        if (veh) {
          db.routes.filter(route => route.id !== rt.id && route.schoolId === rt.schoolId && route.vehicleId === veh.id).forEach(route => { route.vehicleId = null; });
          veh.routeId = rt.id;
        }
      }
    }

    if (body.driverId !== undefined) {
      db.drivers.forEach((d) => {
        if (d.routeId === rt.id) d.routeId = null;
      });
      rt.driverId = nextDriverId;
      if (nextDriverId) {
        const drv = db.drivers.find((d) => d.id === nextDriverId);
        if (drv) drv.routeId = rt.id;
      }
    }

    pushActivity(db, {
      type: "route_updated",
      title: "Route updated",
      description: `${rt.name} (${rt.active !== false ? "Active" : "Inactive"}, ${rt.stops.length} stops)`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: "route",
      title: "Route schedule/stops updated",
      message: `${rt.name} was updated by ${auth.user.fullName}.`,
    });

    return { route: enrichRoute(rt, db) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { route: res.route, message: `Updated route ${res.route.name}` });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;
  return jsonErr(req, FIXED_ROUTES_MESSAGE, 409);
}
