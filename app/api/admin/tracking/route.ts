import { type NextRequest } from "next/server";
import { requireRole, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { readDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const today = todayIST();

  const items = db.vehicles.map((v) => {
    const driver = db.drivers.find((d) => d.id === v.driverId) || null;
    const route = db.routes.find((r) => r.id === v.routeId || r.vehicleId === v.id) || null;
    const telemetry = db.telemetry.find((t) => t.vehicleId === v.id) || null;
    const activeTrip =
      db.trips.find((t) => t.date === today && t.vehicleId === v.id && t.startedAt && !t.endedAt) ||
      null;

    const studentCount = route
      ? db.students.filter((s) => s.active && s.routeId === route.id).length
      : 0;

    let liveStatus: "Moving" | "Idle" | "Workshop" | "Offline" = "Offline";
    if (v.inWorkshop || v.active === false) liveStatus = "Workshop";
    else if (telemetry?.ignition && (telemetry?.speed || 0) > 2) liveStatus = "Moving";
    else if (telemetry?.ignition) liveStatus = "Idle";

    return {
      vehicleId: v.id,
      regNo: v.regNo,
      type: v.type,
      gpsDeviceId: v.gpsDeviceId,
      gpsOk: v.gpsOk,
      cctvWorking: v.cctvWorking,
      driverId: driver?.id || null,
      driverName: driver?.name || "Unassigned",
      driverPhone: driver?.phone || null,
      routeId: route?.id || null,
      routeName: route?.name || "Unassigned",
      stopsCount: route?.stops.length || 0,
      studentCount,
      liveStatus,
      activeTripId: activeTrip?.id || null,
      activeTripShift: activeTrip?.shift || null,
      lastTelemetry: telemetry
        ? {
            at: telemetry.at,
            lat: telemetry.lat,
            lng: telemetry.lng,
            speed: telemetry.speed,
            ignition: telemetry.ignition,
            gsm: telemetry.gsm,
            battery: telemetry.battery,
            odo: telemetry.odo,
            source: telemetry.source,
          }
        : null,
    };
  });

  return jsonOk(req, {
    integrationStatus: "Tracking integration pending",
    integrationNote:
      "Real-time GPS hardware socket stream is pending integration. Displaying latest saved vehicle assignments, active trips, and cached telemetry snapshots from the database.",
    vehicles: items,
  });
}
