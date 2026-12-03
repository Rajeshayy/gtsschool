import type { DbSchema, RouteRecord } from "@/lib/db/types";

export function assignedBus(db: Pick<DbSchema, "vehicles">, route: RouteRecord) {
  const vehicles = db.vehicles.filter(vehicle => vehicle.schoolId === route.schoolId);
  return vehicles.find(vehicle => vehicle.id === route.vehicleId) ??
    vehicles.find(vehicle => vehicle.routeId === route.id);
}

export function assignedRoute(db: Pick<DbSchema, "routes">, schoolId: string, routeId?: string | null) {
  return db.routes.find(route => route.id === routeId && route.schoolId === schoolId && route.active !== false);
}
