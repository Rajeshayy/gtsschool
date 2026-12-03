import { cache } from "react";
import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { isTripActiveNow, readDb, resolveTripStatus, resolveVehicleStatus, todayIST } from "@/lib/db";
import { TRANSPORT_WORKSPACE_ROLES } from "./workspace-access";

export const requireTransportWorkspaceAccess = cache(async () => {
  const profile = await currentProfile();
  if (!profile) redirect("/login");
  if (!TRANSPORT_WORKSPACE_ROLES.includes(profile.role)) redirect("/unauthorized");
  return profile;
});

export async function getSupervisorWorkspace() {
  const { school_id: schoolId } = await requireTransportWorkspaceAccess();
  const db = (await readDb());
  const date = todayIST();
  const vehicles = db.vehicles.filter(vehicle => vehicle.schoolId === schoolId);
  const drivers = new Map(db.drivers.filter(driver => driver.schoolId === schoolId).map(driver => [driver.id, driver.name]));
  const routes = db.routes.filter(route => route.schoolId === schoolId).sort((a, b) => a.routeNo - b.routeNo);
  const routesById = new Map(routes.map(route => [route.id, route]));
  const vehiclesById = new Map(vehicles.map(vehicle => [vehicle.id, vehicle]));
  const trips = db.trips.filter(trip => trip.date === date && routesById.has(trip.routeId) &&
    (!trip.vehicleId || vehiclesById.has(trip.vehicleId)));
  const busLabel = (vehicleId: string | null) => {
    const vehicle = vehicleId ? vehiclesById.get(vehicleId) : undefined;
    return vehicle ? vehicle.busNumber || vehicle.regNo : "Unassigned";
  };
  const lastSignals = new Map<string, number>();
  for (const point of db.trackingLogs ?? []) {
    if (point.source === "manual" || !vehiclesById.has(point.vehicleId)) continue;
    const timestamp = Date.parse(point.timestamp);
    if (timestamp > (lastSignals.get(point.vehicleId) ?? 0)) lastSignals.set(point.vehicleId, timestamp);
  }
  for (const point of db.telemetry) {
    if (!vehiclesById.has(point.vehicleId)) continue;
    const timestamp = Date.parse(point.at);
    if (timestamp > (lastSignals.get(point.vehicleId) ?? 0)) lastSignals.set(point.vehicleId, timestamp);
  }

  return {
    date,
    checkedAt: new Date().toISOString(),
    routes: routes.map(route => ({
      id: route.id,
      code: route.routeCode || `Route ${route.routeNo}`,
      name: route.name,
      active: route.active !== false,
      start: route.startLocation || route.stops[0]?.name,
      end: route.endLocation || route.stops.at(-1)?.name,
      stopCount: route.stops.length,
      bus: busLabel(route.vehicleId),
      trips: trips.filter(trip => trip.routeId === route.id).map(trip => ({
        id: trip.id, shift: trip.shift, status: resolveTripStatus(trip), bus: busLabel(trip.vehicleId),
        departure: trip.scheduledStartTime, arrival: trip.expectedArrivalTime,
      })),
    })),
    buses: vehicles.map(vehicle => {
      const assignedRoutes = routes.filter(route => route.vehicleId === vehicle.id || route.id === vehicle.routeId);
      const timestamp = lastSignals.get(vehicle.id);
      return {
        id: vehicle.id,
        label: busLabel(vehicle.id),
        registration: vehicle.regNo,
        driver: vehicle.driverId ? drivers.get(vehicle.driverId) : undefined,
        routes: assignedRoutes.map(route => route.routeCode || route.name),
        seats: vehicle.seatsPermitted,
        status: resolveVehicleStatus(vehicle),
        lastSignal: timestamp ? new Date(timestamp).toISOString() : undefined,
        trips: trips.filter(trip => trip.vehicleId === vehicle.id).length,
      };
    }),
    runningTrips: trips.filter(isTripActiveNow).length,
    tripCount: trips.length,
  };
}
