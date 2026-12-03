import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, pushNotification } from "@/lib/db";
import { isMapCoordinate, TRACKING_TRAIL_LIMIT } from "@/lib/transport/live-tracking";

function coordinate(value: unknown) {
  return typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
}

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

/**
 * Location Ingestion API for Driver Mobile App & AIS-140 GPS Hardware Gateways.
 * Accepts: { vehicleId, driverId?, tripId?, lat, lng, speed?, heading?, timestamp?, source? }
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "transport_admin", "admin"]);
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => null)) ?? {};
  const vehicleId = String(body.vehicleId || "").trim();
  const lat = coordinate(body.lat);
  const lng = coordinate(body.lng);
  const speed = body.speed != null ? Number(body.speed) : 0;
  const heading = body.heading != null ? Number(body.heading) : 0;
  const driverId = body.driverId ? String(body.driverId) : null;
  const tripId = body.tripId ? String(body.tripId) : null;
  const timestamp =
    typeof body.timestamp === "string" && !Number.isNaN(new Date(body.timestamp).getTime())
      ? new Date(body.timestamp).toISOString()
      : new Date().toISOString();

  const source: "gps_device" | "driver_app" | "manual" =
    body.source === "gps_device" || body.source === "driver_app"
      ? body.source
      : auth.user.role === "driver"
      ? "driver_app"
      : "gps_device";

  if (!vehicleId) return jsonErr(req, "vehicleId is required.");
  if (!isMapCoordinate({ lat, lng })) {
    return jsonErr(req, "Valid numeric latitude (-90..90) and longitude (-180..180) are required.");
  }

  if (auth.user.role === "driver" && auth.user.vehicleId && auth.user.vehicleId !== vehicleId) {
    return jsonErr(req, "Forbidden: drivers may only post location for their assigned bus.", 403);
  }

  const res = (await mutateDb((db) => {
    const vehicle = db.vehicles.find((v) => v.id === vehicleId && v.schoolId === auth.user.schoolId);
    if (!vehicle) return { error: "Vehicle not found", status: 404 };
    if (auth.user.role === "driver" && !auth.user.vehicleId) {
      const driver = db.drivers.find(item => item.schoolId === auth.user.schoolId && item.active !== false &&
        (item.userId === auth.user.id || (!!auth.user.email && item.email?.toLowerCase() === auth.user.email.toLowerCase())));
      if (!driver || (driver.vehicleId !== vehicleId && vehicle.driverId !== driver.id)) {
        return { error: "Forbidden: drivers may only post location for their assigned bus.", status: 403 };
      }
    }

    const point = {
      id: `trk-${crypto.randomUUID().slice(0, 8)}`,
      vehicleId,
      driverId: driverId || vehicle.driverId || null,
      tripId,
      lat,
      lng,
      speed: Number.isFinite(speed) ? Math.max(0, speed) : 0,
      heading: Number.isFinite(heading) ? heading : 0,
      timestamp,
      source,
    };

    const logs = db.trackingLogs ?? [];
    const fleet = new Set(db.vehicles.map(item => item.id));
    const recent = [...logs.filter(item => item.vehicleId === vehicleId), point]
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
      .slice(-TRACKING_TRAIL_LIMIT);
    db.trackingLogs = [...logs.filter(item => item.vehicleId !== vehicleId && fleet.has(item.vehicleId)), ...recent];

    const tlIdx = db.telemetry.findIndex((t) => t.vehicleId === vehicleId);
    const tlRecord = {
      vehicleId,
      at: timestamp,
      lat,
      lng,
      speed: point.speed,
      ignition: point.speed > 0 || source === "gps_device",
      gsm: 4,
      battery: 13.6,
      odo: vehicle.odo,
      panic: Boolean(body.panic),
      source: (source === "driver_app" ? "phone" : "device") as "phone" | "device",
    };

    if (tlIdx !== -1) {
      db.telemetry[tlIdx] = { ...db.telemetry[tlIdx], ...tlRecord };
    } else {
      db.telemetry.push(tlRecord);
    }
    vehicle.gpsOk = true;

    const maxSpeed = db.transportSettings?.defaultMaxSpeedKmh ?? db.school.thresholds.overspeedKmh ?? 40;
    if (point.speed > maxSpeed) {
      db.alerts.unshift({
        id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        kind: "overspeed",
        severity: 1,
        message: `${vehicle.regNo} reported ${Math.round(point.speed)} km/h (limit ${maxSpeed} km/h)`,
        vehicleId: vehicle.id,
        routeId: vehicle.routeId || undefined,
        status: "Open",
        created_at: timestamp,
        acked_at: null,
      });
      pushNotification(db, {
        category: "alert",
        title: "Overspeed alert",
        message: `${vehicle.regNo} recorded ${Math.round(point.speed)} km/h via ${source}.`,
      });
    }

    pushActivity(db, {
      type: "tracking_updated",
      title: "GPS location ping received",
      description: `${vehicle.regNo} @ ${lat.toFixed(4)}, ${lng.toFixed(4)} (${point.speed} km/h)`,
      actor: auth.user.fullName,
    });

    return { point, telemetry: tlRecord };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { ...res, message: "Location recorded" }, 201);
}
