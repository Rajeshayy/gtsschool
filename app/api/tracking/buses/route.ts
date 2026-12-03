import { assignedBus } from "@/lib/transport/assignments";
import { type NextRequest } from "next/server";
import { requireRole, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { isTripActiveNow, readDb, resolveTripStatus, resolveVehicleStatus, todayIST } from "@/lib/db";
import { TRANSPORT_WORKSPACE_ROLES } from "@/lib/transport/workspace-access";
import {
  TRACKING_TRAIL_LIMIT, isMapCoordinate, type FleetBus,
} from "@/lib/transport/live-tracking";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_WORKSPACE_ROLES, "ops"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const { schoolId } = auth.user;
  const routes = db.routes.filter(route => route.schoolId === schoolId && route.active !== false);
  const drivers = new Map(db.drivers.filter(driver => driver.schoolId === schoolId).map(driver => [driver.id, driver.name]));
  const today = todayIST();
  const now = Date.now();
  const ttl = (db.transportSettings?.gpsStaleMinutes ?? 5) * 60000;
  const buses: FleetBus[] = db.vehicles.filter(vehicle => vehicle.schoolId === schoolId).map(vehicle => {
    const trip = db.trips.find(item => item.vehicleId === vehicle.id && item.date === today &&
      isTripActiveNow(item) && routes.some(route => route.id === item.routeId));
    const route = routes.find(item => item.id === trip?.routeId) ??
      routes.find(item => item.id === vehicle.routeId) ??
      routes.find(item => item.vehicleId === vehicle.id);
    const trail = (db.trackingLogs ?? [])
      .filter(point => point.vehicleId === vehicle.id && (point.source === "gps_device" || point.source === "driver_app") &&
        isMapCoordinate(point) && Date.parse(point.timestamp) <= now)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
      .slice(-TRACKING_TRAIL_LIMIT)
      .map(({ lat, lng, timestamp, speed, heading, source }) => ({
        lat, lng, at: timestamp, speed, heading,
        source: source === "driver_app" ? "driver_app" as const : "gps_device" as const,
      }));
    const lastLocation = trail.at(-1) ?? null;
    const driverId = trip?.driverId || route?.driverId || vehicle.driverId;
    return {
      id: vehicle.id, busNumber: vehicle.busNumber || vehicle.regNo, regNo: vehicle.regNo,
      driverName: driverId ? drivers.get(driverId) ?? null : null,
      routeName: route?.name ?? null, routeId: route?.id,
      status: resolveVehicleStatus(vehicle),
      currentTripStatus: trip ? resolveTripStatus(trip) : null,
      hasLiveGps: !!lastLocation && now - Date.parse(lastLocation.at) <= ttl,
      lastLocation,
      trail,
      stops: (route?.stops ?? []).filter(stop => isMapCoordinate(stop) && (stop.lat !== 0 || stop.lng !== 0) && stop.coordinatesVerified).map(({ id, name, lat, lng }) => ({ id, name, lat, lng })),
    };
  });

  const mapRoutes: FleetBus[] = routes.map(route => {
    const configuredVehicle = assignedBus(db, route);
    const activeBus = buses.find(bus => bus.routeId === route.id && bus.currentTripStatus);
    const bus = activeBus ?? buses.find(item => item.id === configuredVehicle?.id);
    const vehicle = db.vehicles.find(item => item.schoolId === schoolId && item.id === bus?.id);
    const routeDriver = route.driverId || vehicle?.driverId ||
      db.drivers.find(driver => driver.schoolId === schoolId && driver.routeId === route.id)?.id;
    const configuredStops = route.stops.filter(stop => stop.coordinatesVerified);
    const locatedStops = configuredStops.filter(stop => isMapCoordinate(stop) && (stop.lat !== 0 || stop.lng !== 0));
    const passengerPoints = db.students.filter(student => student.schoolId === schoolId && student.active && student.routeId === route.id)
      .flatMap(student => [student.pickupLocation || student.stop, student.dropStop]);
    return {
      id: route.id, routeId: route.id, routeNo: route.routeNo, routeName: route.name,
      busNumber: bus?.busNumber || "Unassigned bus", regNo: bus?.regNo || "", unassigned: !bus,
      driverName: bus?.currentTripStatus && bus.routeId === route.id ? bus.driverName : drivers.get(routeDriver ?? "") ?? null,
      status: bus?.status || "Unassigned",
      currentTripStatus: bus?.routeId === route.id ? bus.currentTripStatus : null,
      lastLocation: bus?.routeId === route.id ? bus.lastLocation : null,
      hasLiveGps: bus?.routeId === route.id && bus.hasLiveGps || false,
      trail: bus?.routeId === route.id ? bus.trail : [],
      stops: locatedStops.map(({ id, name, lat, lng }) => ({ id, name, lat, lng })),
      unlocatedStops: route.stops.filter(stop => !locatedStops.includes(stop)).map(stop => stop.name),
      points: [...new Set([...route.pickupPoints?.map(point => point.name) ?? [], ...passengerPoints].filter((point): point is string => Boolean(point)))],
      geometry: (route.geometry ?? []).filter(isMapCoordinate),
    };
  });
  const unassignedBuses = buses.filter(bus => !routes.some(route => assignedBus(db, route)?.id === bus.id));
  const response = jsonOk(req, { buses, mapRoutes: [...mapRoutes, ...unassignedBuses], gpsConnected: buses.some(bus => bus.hasLiveGps) });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
