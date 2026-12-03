import type { NextRequest } from "next/server";
import { requireRole, jsonOk } from "@/lib/auth/session";
import { readDb, todayIST, isTripActiveNow, resolveDriverStatus, resolveVehicleStatus } from "@/lib/db";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  const db = (await readDb());
  const today = todayIST();
  const students = db.students.filter(s => s.active);
  const activeVehicles = db.vehicles.filter(v => ["Active", "In Service"].includes(resolveVehicleStatus(v))).length;
  const routes = db.routes.map(r => {
    const vehicle = db.vehicles.find(v => v.id === r.vehicleId);
    const driver = db.drivers.find(d => d.id === (r.driverId || vehicle?.driverId));
    return { id: r.id, name: r.name, vehicleRegNo: vehicle?.regNo || "Unassigned", driverName: driver?.name || "Unassigned", studentCount: students.filter(s => s.routeId === r.id).length, capacity: vehicle?.seatsPermitted || 0, active: r.active !== false };
  });
  const response = jsonOk(req, {
    today,
    stats: {
      totalStudents: students.length, totalDrivers: db.drivers.filter(d => d.active !== false).length,
      totalUsers: db.users.length, externalUsers: db.users.filter(u => u.role === "transport_supervisor" && u.active).length,
      totalVehicles: db.vehicles.length, activeVehicles,
      maintenanceVehicles: db.vehicles.filter(v => resolveVehicleStatus(v) === "Maintenance" || v.inWorkshop).length,
      availableDrivers: db.drivers.filter(d => resolveDriverStatus(d, db) === "Available").length,
      activeRoutes: db.routes.filter(r => r.active !== false).length,
      activeTrips: db.trips.filter(t => t.date === today && isTripActiveNow(t)).length,
      openAlerts: db.alerts.filter(a => !a.acked_at && a.status !== "Resolved").length,
      unreadNotifications: (db.notifications || []).filter(n => !n.read).length,
    },
    routes, recentActivity: (db.activities || []).slice(0, 12), notifications: (db.notifications || []).slice(0, 6),
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
