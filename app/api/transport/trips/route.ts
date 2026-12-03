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
import type { TripStatus } from "@/lib/db/types";
import {
  TRANSPORT_ALLOWED_ROLES,
  enrichBus,
  enrichDriver,
  enrichRoute,
  enrichTrip,
} from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

const VALID_TRIP_STATUS: TripStatus[] = [
  "Scheduled",
  "Boarding",
  "Started",
  "In Progress",
  "Delayed",
  "Completed",
  "Cancelled",
];

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const statusFilter = req.nextUrl.searchParams.get("status") || "all";
  const dateFilter = req.nextUrl.searchParams.get("date") || "";

  const trips = [...db.trips]
    .sort((a, b) => `${b.date}_${b.shift}`.localeCompare(`${a.date}_${a.shift}`))
    .map((t) => enrichTrip(t, db))
    .filter((t) => {
      if (dateFilter && t.date !== dateFilter) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (
        q &&
        !`${t.id} ${t.routeName} ${t.vehicleRegNo} ${t.driverName} ${t.status}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

  return jsonOk(req, {
    today: todayIST(),
    trips,
    routes: db.routes.map((r) => enrichRoute(r, db)),
    buses: db.vehicles.map((v) => enrichBus(v, db)),
    drivers: db.drivers.map((d) => enrichDriver(d, db)),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const date = String(body.date || todayIST()).trim();
  const routeId = String(body.routeId || "").trim();
  const shift: "AM" | "PM" | "Special" =
    body.shift === "PM" ? "PM" : body.shift === "Special" ? "Special" : "AM";
  const requestedStatus: TripStatus = VALID_TRIP_STATUS.includes(body.status)
    ? body.status
    : "Scheduled";

  if (!routeId) return jsonErr(req, "Route is required.");

  const res = (await mutateDb((db) => {
    const route = db.routes.find((r) => r.id === routeId);
    if (!route) return { error: "Selected route not found.", status: 404 };

    const vehicleId = String(body.vehicleId || route.vehicleId || "");
    if (!vehicleId) return { error: "A bus must be assigned to the trip.", status: 400 };
    const vehicle = db.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return { error: "Selected bus not found.", status: 404 };

    const busStatus = resolveVehicleStatus(vehicle);
    if (busStatus === "Maintenance" || vehicle.inWorkshop) {
      return {
        error: `Cannot assign bus ${vehicle.regNo} — bus is currently in Maintenance.`,
        status: 400,
      };
    }
    if (busStatus === "Inactive" && requestedStatus !== "Scheduled" && requestedStatus !== "Cancelled") {
      return {
        error: `Cannot assign inactive bus ${vehicle.regNo} to an active trip.`,
        status: 400,
      };
    }

    const driverId = body.driverId
      ? String(body.driverId)
      : route.driverId || vehicle.driverId || null;

    if (driverId) {
      const drv = db.drivers.find((d) => d.id === driverId);
      if (!drv) return { error: "Selected driver not found.", status: 404 };
      if (isDriverLicenseExpired(drv.licenceExpiry)) {
        return {
          error: `Cannot assign driver ${drv.name} — driving license expired on ${drv.licenceExpiry}.`,
          status: 400,
        };
      }
      if (drv.active === false || drv.availabilityStatus === "Inactive") {
        return { error: `Driver ${drv.name} is inactive.`, status: 400 };
      }
    }

    const id = `${date}_${routeId}_${shift}${shift === "Special" ? `_${Date.now().toString(36).slice(-4)}` : ""}`;
    if (db.trips.some((t) => t.id === id)) {
      return {
        error: `A ${shift} trip for ${route.name} on ${date} already exists.`,
        status: 409,
      };
    }

    const isStarted = ["Boarding", "Started", "In Progress", "Delayed", "Completed"].includes(
      requestedStatus
    );
    const isEnded = requestedStatus === "Completed";
    const nowIso = new Date().toISOString();

    const trip = {
      id,
      date,
      routeId,
      shift,
      vehicleId: vehicle.id,
      driverId,
      status: requestedStatus,
      scheduledStartTime:
        String(body.scheduledStartTime || "").trim() ||
        (shift === "AM" ? route.stops[0]?.time || "07:00" : "15:25"),
      expectedArrivalTime:
        String(body.expectedArrivalTime || "").trim() ||
        (shift === "AM" ? "07:55" : "16:20"),
      actualArrivalTime: isEnded ? nowIso : null,
      notes: String(body.notes || "").trim() || undefined,
      startedAt: isStarted ? nowIso : null,
      endedAt: isEnded ? nowIso : null,
      log: {},
    };

    db.trips.unshift(trip);

    pushActivity(db, {
      type: "trip_updated",
      title: `Trip created (${requestedStatus})`,
      description: `${route.name} (${shift}) · ${vehicle.regNo} · ${date}`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: requestedStatus === "Delayed" ? "delay" : "trip",
      title: `Trip ${requestedStatus}`,
      message: `${route.name} (${shift} · ${vehicle.regNo}) created with status ${requestedStatus}.`,
    });

    return { trip: enrichTrip(trip, db) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { trip: res.trip, message: `Trip created (${res.trip.status})` }, 201);
}
