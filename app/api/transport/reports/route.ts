import { type NextRequest } from "next/server";
import { requireRole, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { readDb } from "@/lib/db";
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

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const fromDate = req.nextUrl.searchParams.get("fromDate") || "";
  const toDate = req.nextUrl.searchParams.get("toDate") || "";
  const routeId = req.nextUrl.searchParams.get("routeId") || "all";
  const vehicleId = req.nextUrl.searchParams.get("vehicleId") || "all";
  const driverId = req.nextUrl.searchParams.get("driverId") || "all";

  const filteredTrips = db.trips
    .map((t) => enrichTrip(t, db))
    .filter((t) => {
      if (fromDate && t.date < fromDate) return false;
      if (toDate && t.date > toDate) return false;
      if (routeId !== "all" && t.routeId !== routeId) return false;
      if (vehicleId !== "all" && t.vehicleId !== vehicleId) return false;
      if (driverId !== "all" && t.driverId !== driverId) return false;
      return true;
    })
    .sort((a, b) => `${b.date}_${b.shift}`.localeCompare(`${a.date}_${a.shift}`));

  const routes = db.routes
    .map((r) => enrichRoute(r, db))
    .filter((r) => routeId === "all" || r.id === routeId)
    .map((r) => {
      const bus = db.vehicles.find((v) => v.id === r.vehicleId) || null;
      const capacity = bus?.seatsPermitted || 0;
      const utilizationPct = capacity > 0 ? Math.round((r.studentCount / capacity) * 100) : 0;
      const routeTrips = filteredTrips.filter((t) => t.routeId === r.id);
      return {
        routeId: r.id,
        routeCode: r.routeCode,
        routeName: r.name,
        vehicleRegNo: r.vehicleRegNo || "Unassigned",
        driverName: r.driverName || "Unassigned",
        studentsCount: r.studentCount,
        capacity,
        utilizationPct,
        tripsCount: routeTrips.length,
        active: r.active,
      };
    });

  const buses = db.vehicles
    .map((v) => enrichBus(v, db))
    .filter((b) => vehicleId === "all" || b.id === vehicleId)
    .map((b) => {
      const rt = db.routes.find((r) => r.id === b.routeId) || null;
      const studentsAssigned = rt
        ? db.students.filter((s) => s.active && s.routeId === rt.id).length
        : 0;
      const tripsDone = filteredTrips.filter((t) => t.vehicleId === b.id).length;
      return {
        vehicleId: b.id,
        busNumber: b.busNumber,
        regNo: b.regNo,
        type: b.type,
        capacity: b.seatsPermitted,
        studentsAssigned,
        utilizationPct:
          b.seatsPermitted > 0 ? Math.round((studentsAssigned / b.seatsPermitted) * 100) : 0,
        status: b.status,
        active: b.active,
        tripsCount: tripsDone,
        odo: b.odo,
      };
    });

  const drivers = db.drivers
    .map((d) => enrichDriver(d, db))
    .filter((d) => driverId === "all" || d.id === driverId)
    .map((d) => ({
      driverId: d.id,
      employeeId: d.employeeId,
      name: d.name,
      phone: d.phone,
      licenceExpiry: d.licenceExpiry,
      licenseExpired: d.licenseExpired,
      availabilityStatus: d.availabilityStatus,
      assignedVehicleRegNo: d.assignedVehicleRegNo || "Unassigned",
      assignedRouteName: d.assignedRouteName || "Unassigned",
      tripsInPeriod: filteredTrips.filter((t) => t.driverId === d.id).length,
    }));

  const delayedTrips = filteredTrips.filter((t) => t.status === "Delayed");

  return jsonOk(req, {
    generatedAt: new Date().toISOString(),
    summary: {
      totalBuses: buses.length,
      activeBuses: buses.filter((b) => b.active).length,
      inactiveOrMaintBuses: buses.filter((b) => !b.active).length,
      totalTrips: filteredTrips.length,
      delayedTrips: delayedTrips.length,
      studentsUsingTransport: db.students.filter((s) => s.active && Boolean(s.routeId)).length,
    },
    filters: {
      routes: db.routes.map((r) => ({ id: r.id, name: r.name })),
      buses: db.vehicles.map((v) => ({ id: v.id, regNo: v.regNo })),
      drivers: db.drivers.map((d) => ({ id: d.id, name: d.name })),
    },
    routeUtilization: routes,
    busUtilization: buses,
    driverActivity: drivers,
    tripHistory: filteredTrips,
    delayedTrips,
  });
}
