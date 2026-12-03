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
} from "@/lib/db";
import type { TripStatus } from "@/lib/db/types";
import { TRANSPORT_ALLOWED_ROLES, enrichTrip } from "@/lib/transport/helpers";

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

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const db = (await readDb());
  const trip = db.trips.find((t) => t.id === id);
  if (!trip) return jsonErr(req, "Trip not found", 404);

  const studentLogs = db.students
    .filter((s) => s.active && s.routeId === trip.routeId)
    .map((s) => ({
      studentId: s.id,
      name: s.name,
      cls: s.cls,
      stop: s.pickupLocation || s.stop,
      log: trip.log[s.id] || null,
    }));

  return jsonOk(req, { trip: enrichTrip(trip, db), studentLogs });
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
    const trip = db.trips.find((t) => t.id === id);
    if (!trip) return { error: "Trip not found", status: 404 };

    const nextVehicleId =
      body.vehicleId !== undefined ? String(body.vehicleId) : trip.vehicleId;
    const nextDriverId =
      body.driverId !== undefined
        ? body.driverId
          ? String(body.driverId)
          : null
        : trip.driverId;
    const nextStatus: TripStatus | undefined = VALID_TRIP_STATUS.includes(body.status)
      ? body.status
      : trip.status;

    const vehicle = db.vehicles.find((v) => v.id === nextVehicleId);
    if (!vehicle) return { error: "Assigned bus not found", status: 404 };

    const activeOrStarting =
      !nextStatus || !["Completed", "Cancelled"].includes(nextStatus);
    if (
      activeOrStarting &&
      (resolveVehicleStatus(vehicle) === "Maintenance" || vehicle.inWorkshop)
    ) {
      return {
        error: `Cannot assign bus ${vehicle.regNo} to active trip — bus is in Maintenance.`,
        status: 400,
      };
    }

    if (nextDriverId) {
      const drv = db.drivers.find((d) => d.id === nextDriverId);
      if (drv && activeOrStarting && isDriverLicenseExpired(drv.licenceExpiry)) {
        return {
          error: `Cannot assign driver ${drv.name} — license expired on ${drv.licenceExpiry}.`,
          status: 400,
        };
      }
    }

    trip.vehicleId = nextVehicleId;
    trip.driverId = nextDriverId;
    if (typeof body.scheduledStartTime === "string") {
      trip.scheduledStartTime = body.scheduledStartTime;
    }
    if (typeof body.expectedArrivalTime === "string") {
      trip.expectedArrivalTime = body.expectedArrivalTime;
    }
    if (typeof body.notes === "string") {
      trip.notes = body.notes.trim();
    }

    if (VALID_TRIP_STATUS.includes(body.status)) {
      const nowIso = new Date().toISOString();
      trip.status = body.status;
      if (body.status === "Scheduled") {
        trip.startedAt = null;
        trip.endedAt = null;
        trip.actualArrivalTime = null;
      } else if (["Boarding", "Started", "In Progress", "Delayed"].includes(body.status)) {
        if (!trip.startedAt) trip.startedAt = nowIso;
        trip.endedAt = null;
        trip.actualArrivalTime = null;
      } else if (body.status === "Completed") {
        if (!trip.startedAt) trip.startedAt = nowIso;
        trip.endedAt = nowIso;
        trip.actualArrivalTime = body.actualArrivalTime ? String(body.actualArrivalTime) : nowIso;
      } else if (body.status === "Cancelled") {
        trip.endedAt = nowIso;
      }
    }

    const rt = db.routes.find((r) => r.id === trip.routeId);
    pushActivity(db, {
      type: "trip_updated",
      title: "Trip status updated",
      description: `${rt?.name || trip.routeId} (${trip.shift}) -> ${trip.status}`,
      actor: auth.user.fullName,
    });
    if (trip.status === "Delayed") {
      pushNotification(db, {
        category: "delay",
        title: "Trip delayed",
        message: `${rt?.name || trip.routeId} (${vehicle.regNo}) marked Delayed.`,
      });
    }

    return { trip: enrichTrip(trip, db) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { trip: res.trip, message: `Trip updated (${res.trip.status})` });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const removed = (await mutateDb((db) => {
    const idx = db.trips.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const [rem] = db.trips.splice(idx, 1);
    pushActivity(db, {
      type: "trip_updated",
      title: "Trip removed",
      description: `Removed trip ${rem.id}`,
      actor: auth.user.fullName,
    });
    return rem;
  }));

  if (!removed) return jsonErr(req, "Trip not found", 404);
  return jsonOk(req, { message: "Trip deleted" });
}
