import type { RouteRecord } from "@/lib/db/types";

export function routePickupNames(route: { stops: { name: string }[]; pickupPoints?: { name: string }[] }): string[] {
  return [...route.stops.map(stop => stop.name), ...(route.pickupPoints || []).map(point => point.name)];
}

/** A pickup point must be an existing stop on the student's assigned route. */
export function validateStudentPickup(
  routes: RouteRecord[], routeId: string | null, pickupLocation: string, stop = pickupLocation
): string | null {
  if (!routeId) return pickupLocation || stop ? "Select a route before selecting a pickup point." : null;
  const route = routes.find(route => route.id === routeId && route.active !== false);
  if (!route) return "Selected route not found.";
  if (!pickupLocation || !stop) return "Select a pickup point from the selected route.";
  if (pickupLocation !== stop || !routePickupNames(route).includes(pickupLocation)) {
    return "Pickup point must be a stop on the selected route.";
  }
  return null;
}
