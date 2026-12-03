import { type NextRequest } from "next/server";
import { requireRole, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import {
  isTripActiveNow,
  readDb,
  resolveDriverStatus,
  resolveVehicleStatus,
  todayIST,
} from "@/lib/db";
import {
  TRANSPORT_ALLOWED_ROLES,
  TRANSPORT_NOTIFICATION_CATEGORIES,
  enrichBus,
  enrichTrip,
} from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const today = todayIST();

  const totalBuses = db.vehicles.length;
  const activeBuses = db.vehicles.filter((v) => {
    const st = resolveVehicleStatus(v);
    return st === "Active" || st === "In Service";
  }).length;
  const totalDrivers = db.drivers.length;
  const driversAvailable = db.drivers.filter(
    (d) => resolveDriverStatus(d, db) === "Available"
  ).length;
  const activeRoutes = db.routes.filter((r) => r.active !== false).length;
  const tripsRunningToday = db.trips.filter(
    (t) => t.date === today && isTripActiveNow(t)
  ).length;
  const studentsUsingTransport = db.students.filter(
    (s) => s.active && Boolean(s.routeId)
  ).length;
  const activeAlerts = db.alerts.filter(
    (a) => a.status !== "Resolved" && !a.acked_at
  ).length;

  const unreadNotifications = (db.notifications || []).filter(
    (n) => !n.read && TRANSPORT_NOTIFICATION_CATEGORIES.has(n.category)
  ).length;

  const liveOverview = db.vehicles.map((v) => enrichBus(v, db, today));
  const tripsToday = db.trips
    .filter((t) => t.date === today)
    .map((t) => enrichTrip(t, db));

  const anyLiveGps = liveOverview.some((b) => b.hasLiveGps);

  return jsonOk(req, {
    today,
    departmentName:
      db.transportSettings?.departmentName ||
      "The Premia Academy · Transport Department",
    gpsStatus: anyLiveGps ? "Live GPS Active" : "Waiting for GPS connection",
    stats: {
      totalBuses,
      activeBuses,
      totalDrivers,
      driversAvailable,
      activeRoutes,
      tripsRunningToday,
      studentsUsingTransport,
      activeAlerts,
      unreadNotifications,
    },
    liveOverview,
    tripsToday,
  });
}
