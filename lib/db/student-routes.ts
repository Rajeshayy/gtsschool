import type { DbSchema, RouteRecord } from "./types";

export const FIXED_ROUTES_MESSAGE = "Routes 1 through 4 are the fixed active routes.";

export function createStudentRoutes(schoolId: string, schoolName: string): RouteRecord[] {
  return [1, 2, 3, 4].map(routeNo => ({
    id: `route-${routeNo}`, schoolId, routeNo, name: `Route ${routeNo}`,
    routeCode: `RT-0${routeNo}`, endLocation: schoolName, vehicleId: null,
    additionalPassengers: 0, stops: [], active: true,
  }));
}

/** Consolidate the legacy analysis routes into the corresponding numbered routes. */
export function normalizeStudentRoutes(db: DbSchema): void {
  const redirects = new Map<string, string>();
  const routes = createStudentRoutes(db.school.id, db.school.name).map(defaultRoute => {
    const { routeNo, name, routeCode } = defaultRoute;
    const sample = db.routes.find(route => route.id === `analysis-route-0${routeNo}`);
    const existing = db.routes.find(route => route.schoolId === db.school.id &&
      route.routeNo === routeNo && !route.id.startsWith("analysis-route-"));
    const route = { ...(existing ?? defaultRoute), name, active: true };
    route.routeCode ||= routeCode;

    if (sample) {
      redirects.set(sample.id, route.id);
      route.stops = [...route.stops, ...sample.stops.filter(stop => !route.stops.some(current => current.name === stop.name))];
      if (sample.pickupPoints?.length) {
        const points = route.pickupPoints ?? [];
        route.pickupPoints = [...points, ...sample.pickupPoints.filter(point => !points.some(current => current.name === point.name))];
      }
    }
    return route;
  });

  if (redirects.size) {
    for (const records of [db.students, db.vehicles, db.drivers, db.trips, db.schedules ?? []]) {
      for (const record of records) {
        const routeId = record.routeId && redirects.get(record.routeId);
        if (routeId) record.routeId = routeId;
      }
    }
  }
  const configured = new Set(routes.map(route => route.id));
  db.routes = [...routes, ...db.routes.filter(route => !configured.has(route.id)).map(route =>
    redirects.has(route.id) ? { ...route, active: false } : route)];
}
