import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import {
  isDriverLicenseExpired,
  mutateDb,
  pushActivity,
  pushNotification,
  readDb,
  resolveVehicleStatus,
  todayIST,
} from "@/lib/db";
import type { VehicleOperationalStatus } from "@/lib/db/types";
import { TRANSPORT_ALLOWED_ROLES, enrichBus, enrichTrip } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

const VALID_STATUSES: VehicleOperationalStatus[] = [
  "Active",
  "In Service",
  "Maintenance",
  "Inactive",
];

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const db = (await readDb());
  const vehicle = db.vehicles.find((v) => v.id === id);
  if (!vehicle) return jsonErr(req, "Bus not found", 404);

  const tripsHistory = db.trips
    .filter((t) => t.vehicleId === id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 20)
    .map((t) => enrichTrip(t, db));

  const maintenanceHistory = db.jobs.filter((j) => j.vehicleId === id);
  const fuelHistory = db.fuel.filter((f) => f.vehicleId === id);

  return jsonOk(req, {
    bus: enrichBus(vehicle, db),
    history: {
      trips: tripsHistory,
      maintenance: maintenanceHistory,
      fuel: fuelHistory,
    },
  });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  if (body.routeId) {
    const db = (await readDb());
    const route = db.routes.find(route => route.id === String(body.routeId));
    if (!route || route.active === false) return jsonErr(req, "Select an existing active route.", 400);
    if (route.vehicleId && route.vehicleId !== id) return jsonErr(req, "This route is assigned to another vehicle. Unassign it first.", 409);
    if (db.vehicles.some(vehicle => vehicle.id !== id && vehicle.routeId === route.id)) return jsonErr(req, "This route is assigned to another vehicle. Unassign it first.", 409);
  }

  const today = todayIST();

  const res = (await mutateDb((db) => {
    const v = db.vehicles.find((x) => x.id === id);
    if (!v) return { error: "Bus not found", status: 404 };

    const nextStatus: VehicleOperationalStatus = VALID_STATUSES.includes(body.status)
      ? body.status
      : body.active === true
      ? "Active"
      : body.active === false
      ? "Inactive"
      : resolveVehicleStatus(v);

    const nextDriverId =
      body.driverId !== undefined
        ? body.driverId
          ? String(body.driverId)
          : null
        : v.driverId;

    if (
      nextDriverId &&
      (nextStatus === "Active" || nextStatus === "In Service")
    ) {
      const drv = db.drivers.find((d) => d.id === nextDriverId);
      if (!drv) return { error: "Selected driver not found.", status: 404 };
      if (isDriverLicenseExpired(drv.licenceExpiry)) {
        return {
          error: `Cannot assign driver ${drv.name} to an active bus — driving license expired on ${drv.licenceExpiry}.`,
          status: 400,
        };
      }
    }

    if (typeof body.busNumber === "string" && body.busNumber.trim()) {
      v.busNumber = body.busNumber.trim().toUpperCase();
    }
    const nextReg = String(body.regNo || body.registrationNumber || "")
      .trim()
      .toUpperCase();
    if (nextReg) {
      if (
        nextReg !== v.regNo &&
        db.vehicles.some((x) => x.id !== id && x.regNo.toUpperCase() === nextReg)
      ) {
        return { error: `Another bus already uses ${nextReg}.`, status: 409 };
      }
      v.regNo = nextReg;
    }
    if (["Bus", "Tempo Traveller", "Van"].includes(body.type)) v.type = body.type;
    if (body.capacity != null || body.seatsPermitted != null) {
      const cap = Number(body.capacity ?? body.seatsPermitted);
      if (cap > 0) v.seatsPermitted = cap;
    }
    if (typeof body.gpsDeviceId === "string") v.gpsDeviceId = body.gpsDeviceId.trim();
    if (typeof body.lastServiceDate === "string") v.lastServiceDate = body.lastServiceDate;
    if (typeof body.nextServiceDate === "string") v.nextServiceDate = body.nextServiceDate;

    v.status = nextStatus;
    v.inWorkshop = nextStatus === "Maintenance";
    v.active = nextStatus === "Active" || nextStatus === "In Service";

    if (body.driverId !== undefined) {
      db.drivers.forEach((d) => {
        if (d.vehicleId === v.id) d.vehicleId = null;
      });
      v.driverId = nextDriverId;
      if (nextDriverId) {
        const drv = db.drivers.find((d) => d.id === nextDriverId);
        if (drv) drv.vehicleId = v.id;
      }
    }

    if (body.routeId !== undefined) {
      const nextRouteId = body.routeId ? String(body.routeId) : null;
      db.routes.forEach((r) => {
        if (r.vehicleId === v.id) r.vehicleId = null;
      });
      v.routeId = nextRouteId;
      if (nextRouteId) {
        const rt = db.routes.find((r) => r.id === nextRouteId);
        if (rt) rt.vehicleId = v.id;
      }
    }

    pushActivity(db, {
      type: "vehicle_updated",
      title: "Bus updated",
      description: `${v.regNo} updated · Status: ${nextStatus}`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: nextStatus === "Maintenance" ? "maintenance" : "vehicle",
      title: nextStatus === "Maintenance" ? "Bus marked in Maintenance" : "Bus updated",
      message: `${v.regNo} status set to ${nextStatus} by ${auth.user.fullName}.`,
    });

    return { bus: enrichBus(v, db, today) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { bus: res.bus, message: `Updated bus ${res.bus.regNo}` });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const removed = (await mutateDb((db) => {
    const idx = db.vehicles.findIndex((v) => v.id === id);
    if (idx === -1) return null;
    const [rem] = db.vehicles.splice(idx, 1);
    db.drivers.forEach((d) => {
      if (d.vehicleId === id) d.vehicleId = null;
    });
    db.routes.forEach((r) => {
      if (r.vehicleId === id) r.vehicleId = null;
    });
    pushActivity(db, {
      type: "vehicle_updated",
      title: "Bus removed",
      description: `${rem.regNo} removed from transport fleet`,
      actor: auth.user.fullName,
    });
    return rem;
  }));

  if (!removed) return jsonErr(req, "Bus not found", 404);
  return jsonOk(req, { message: `Removed bus ${removed.regNo}` });
}
