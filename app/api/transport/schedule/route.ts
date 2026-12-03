import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import {
  isDriverLicenseExpired,
  mutateDb,
  pushActivity,
  readDb,
  resolveVehicleStatus,
} from "@/lib/db";
import { TRANSPORT_ALLOWED_ROLES } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const tripTypeFilter = req.nextUrl.searchParams.get("tripType") || "all";

  const schedules = (db.schedules || [])
    .map((s) => {
      const rt = db.routes.find((r) => r.id === s.routeId) || null;
      const veh = db.vehicles.find((v) => v.id === s.vehicleId) || null;
      const drv = db.drivers.find((d) => d.id === s.driverId) || null;
      return {
        ...s,
        routeName: rt?.name || s.routeId,
        vehicleRegNo: veh?.regNo || "Unassigned",
        driverName: drv?.name || "Unassigned",
      };
    })
    .filter((s) => tripTypeFilter === "all" || s.tripType === tripTypeFilter);

  return jsonOk(req, {
    schedules,
    routes: db.routes.map((r) => ({ id: r.id, name: r.name, vehicleId: r.vehicleId, driverId: r.driverId })),
    buses: db.vehicles.map((v) => ({ id: v.id, regNo: v.regNo, status: resolveVehicleStatus(v) })),
    drivers: db.drivers.map((d) => ({
      id: d.id,
      name: d.name,
      licenseExpired: isDriverLicenseExpired(d.licenceExpiry),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const routeId = String(body.routeId || "").trim();
  const tripType: "AM" | "PM" | "Special" =
    body.tripType === "PM" ? "PM" : body.tripType === "Special" ? "Special" : "AM";
  const departureTime = String(body.departureTime || "07:00").trim();
  const expectedArrival = String(body.expectedArrival || "07:55").trim();
  const daysOfOperation = Array.isArray(body.daysOfOperation) && body.daysOfOperation.length > 0
    ? body.daysOfOperation.map(String)
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const active = body.active !== false;

  if (!routeId || !departureTime || !expectedArrival) {
    return jsonErr(req, "Route, departure time, and expected arrival time are required.");
  }

  const res = (await mutateDb((db) => {
    const rt = db.routes.find((r) => r.id === routeId);
    if (!rt) return { error: "Selected route not found.", status: 404 };

    const vehicleId = body.vehicleId ? String(body.vehicleId) : rt.vehicleId;
    const driverId = body.driverId ? String(body.driverId) : rt.driverId || null;

    if (vehicleId) {
      const veh = db.vehicles.find((v) => v.id === vehicleId);
      if (veh && active && resolveVehicleStatus(veh) === "Maintenance") {
        return {
          error: `Bus ${veh.regNo} is in Maintenance and cannot be assigned to an active schedule.`,
          status: 400,
        };
      }
    }

    if (driverId && active) {
      const drv = db.drivers.find((d) => d.id === driverId);
      if (drv && isDriverLicenseExpired(drv.licenceExpiry)) {
        return {
          error: `Driver ${drv.name} has an expired license (${drv.licenceExpiry}).`,
          status: 400,
        };
      }
    }

    if (!Array.isArray(db.schedules)) db.schedules = [];
    const record = {
      id: `sch-${crypto.randomUUID().slice(0, 8)}`,
      routeId,
      vehicleId: vehicleId || null,
      driverId,
      tripType,
      departureTime,
      expectedArrival,
      daysOfOperation,
      active,
      notes: String(body.notes || "").trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    db.schedules.unshift(record);

    pushActivity(db, {
      type: "schedule_updated",
      title: "Schedule created",
      description: `${rt.name} (${tripType} · ${departureTime} → ${expectedArrival})`,
      actor: auth.user.fullName,
    });

    return { schedule: record };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { schedule: res.schedule, message: "Schedule added" }, 201);
}
