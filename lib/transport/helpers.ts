import { assignedBus } from "@/lib/transport/assignments";
import {
  isDriverLicenseExpired,
  isTripActiveNow,
  resolveDriverStatus,
  resolveTripStatus,
  resolveVehicleStatus,
  todayIST,
} from "@/lib/db";
import type {
  DbSchema,
  DriverRecord,
  RouteRecord,
  TrackingPointRecord,
  TripRecord,
  VehicleRecord,
} from "@/lib/db/types";

export const TRANSPORT_ALLOWED_ROLES = ["transport_admin", "admin"] as const;

export const TRANSPORT_NOTIFICATION_CATEGORIES = new Set([
  "driver",
  "vehicle",
  "alert",
  "route",
  "trip",
  "delay",
  "gps",
  "maintenance",
]);

export function getLatestRealTrackingPoint(
  vehicleId: string,
  db: DbSchema
): TrackingPointRecord | null {
  const logs = db.trackingLogs || [];
  for (let i = logs.length - 1; i >= 0; i--) {
    if (logs[i].vehicleId === vehicleId) return logs[i];
  }
  return null;
}

export function isRealTrackingFresh(
  point: TrackingPointRecord | null,
  staleMinutes = 5
): boolean {
  if (!point) return false;
  const ageMs = Date.now() - new Date(point.timestamp).getTime();
  return !Number.isNaN(ageMs) && ageMs <= staleMinutes * 60_000;
}

export type LiveOverviewBadge =
  | "On Route"
  | "Delayed"
  | "Waiting"
  | "Offline"
  | "Emergency";

export function enrichBus(v: VehicleRecord, db: DbSchema, today = todayIST()) {
  const driver = db.drivers.find((d) => d.id === v.driverId) || null;
  const route =
    db.routes.find((r) => r.id === v.routeId || r.vehicleId === v.id) || null;
  const status = resolveVehicleStatus(v);
  const activeTrip =
    db.trips.find(
      (t) => t.date === today && t.vehicleId === v.id && isTripActiveNow(t)
    ) || null;
  const staleMin = db.transportSettings?.gpsStaleMinutes ?? 5;
  const realPoint = getLatestRealTrackingPoint(v.id, db);
  const hasLiveGps = isRealTrackingFresh(realPoint, staleMin);
  const snapshotTelemetry =
    db.telemetry.find((t) => t.vehicleId === v.id) || null;

  const hasEmergency =
    Boolean(activeTrip?.sos && !activeTrip.sos.resolvedAt) ||
    Boolean(snapshotTelemetry?.panic) ||
    db.alerts.some(
      (a) =>
        a.vehicleId === v.id &&
        a.status !== "Resolved" &&
        !a.acked_at &&
        a.kind === "sos"
    );

  const tripStatus = activeTrip ? resolveTripStatus(activeTrip) : null;
  let liveBadge: LiveOverviewBadge = "Offline";
  if (hasEmergency) {
    liveBadge = "Emergency";
  } else if (tripStatus === "Delayed") {
    liveBadge = "Delayed";
  } else if (tripStatus && ["Boarding", "Started", "In Progress"].includes(tripStatus)) {
    liveBadge = "On Route";
  } else if (status === "Active" || status === "In Service") {
    liveBadge = "Waiting";
  }

  return {
    ...v,
    busNumber: v.busNumber || `BUS-${v.id.replace("veh-", "").toUpperCase()}`,
    status,
    active: status === "Active" || status === "In Service",
    driverId: driver?.id || null,
    driverName: driver?.name || null,
    driverPhone: driver?.phone || null,
    driverLicenseExpired: driver ? isDriverLicenseExpired(driver.licenceExpiry) : false,
    routeId: route?.id || null,
    routeName: route?.name || null,
    nextServiceDate: v.nextServiceDate || "",
    activeTripId: activeTrip?.id || null,
    currentTripStatus: tripStatus || "No Active Trip",
    liveBadge,
    hasLiveGps,
    trackingStatus: hasLiveGps ? "Live GPS Connected" : "Waiting for GPS connection",
    lastLocation: realPoint
      ? {
          lat: realPoint.lat,
          lng: realPoint.lng,
          speed: realPoint.speed,
          heading: realPoint.heading,
          at: realPoint.timestamp,
          source: realPoint.source,
        }
      : null,
    latestSnapshot: snapshotTelemetry
      ? {
          lat: snapshotTelemetry.lat,
          lng: snapshotTelemetry.lng,
          speed: snapshotTelemetry.speed,
          at: snapshotTelemetry.at,
          source: snapshotTelemetry.source,
        }
      : null,
  };
}

export function enrichDriver(d: DriverRecord, db: DbSchema) {
  const vehicle =
    db.vehicles.find((v) => v.id === d.vehicleId || v.driverId === d.id) || null;
  const route =
    db.routes.find(
      (r) =>
        r.id === d.routeId ||
        r.driverId === d.id ||
        (vehicle && r.vehicleId === vehicle.id)
    ) || null;
  const availabilityStatus = resolveDriverStatus(d, db);
  const licenseExpired = isDriverLicenseExpired(d.licenceExpiry);
  const tripsCount = db.trips.filter((t) => t.driverId === d.id).length;

  const linkedUser = d.userId
    ? db.users.find((u) => u.id === d.userId)
    : d.email
    ? db.users.find((u) => u.email.toLowerCase() === d.email?.toLowerCase())
    : null;
  const isUserActive = linkedUser ? linkedUser.active : (d.active !== false && availabilityStatus !== "Inactive");
  const accountStatus: "ACTIVE" | "INACTIVE" = isUserActive && d.active !== false && availabilityStatus !== "Inactive" ? "ACTIVE" : "INACTIVE";

  return {
    ...d,
    employeeId: d.employeeId || `EMP-${d.id.replace("drv-", "").toUpperCase()}`,
    availabilityStatus,
    active: accountStatus === "ACTIVE",
    accountStatus,
    linkedUserId: linkedUser?.id || d.userId || null,
    licenseExpired,
    assignedVehicleId: vehicle?.id || null,
    assignedVehicleRegNo: vehicle?.regNo || null,
    assignedRouteId: route?.id || null,
    assignedRouteName: route?.name || null,
    tripsCount,
  };
}

export function enrichRoute(r: RouteRecord, db: DbSchema) {
  const vehicle = assignedBus(db, r) || null;
  const driver =
    db.drivers.find((d) => d.schoolId === r.schoolId && d.id === (r.driverId || vehicle?.driverId)) ??
    db.drivers.find((d) => d.schoolId === r.schoolId && d.routeId === r.id) ?? null;
  const studentCount = db.students.filter(
    (s) => s.active && s.routeId === r.id
  ).length;

  return {
    ...r,
    routeCode: r.routeCode || `RT-${String(r.routeNo || 1).padStart(2, "0")}`,
    startLocation: r.startLocation || r.stops[0]?.name || "",
    endLocation: r.endLocation || db.school.name,
    estimatedDistanceKm: r.estimatedDistanceKm ?? Math.max(8, r.stops.length * 4),
    estimatedDurationMin: r.estimatedDurationMin ?? Math.max(20, r.stops.length * 12),
    active: r.active !== false,
    vehicleId: vehicle?.id ?? r.vehicleId,
    vehicleRegNo: vehicle?.regNo || null,
    vehicleStatus: vehicle ? resolveVehicleStatus(vehicle) : null,
    driverId: driver?.id || null,
    driverName: driver?.name || null,
    studentCount,
  };
}

export function enrichTrip(t: TripRecord, db: DbSchema) {
  const route = db.routes.find((r) => r.id === t.routeId) || null;
  const vehicle = db.vehicles.find((v) => v.id === t.vehicleId) || null;
  const driver = db.drivers.find((d) => d.id === t.driverId) || null;
  const status = resolveTripStatus(t);
  const routeStudents = db.students.filter(
    (s) => s.active && s.routeId === t.routeId
  );
  const entries = Object.values(t.log || {});
  const boardedCount = entries.filter((e) => Boolean(e.boardAt)).length;
  const droppedCount = entries.filter(
    (e) => Boolean(e.dropAt) || e.status === "returned"
  ).length;
  const absentCount = entries.filter((e) => e.status === "absent").length;

  return {
    ...t,
    status,
    routeName: route?.name || t.routeId,
    routeCode: route?.routeCode || `RT-${String(route?.routeNo || 1).padStart(2, "0")}`,
    vehicleRegNo: vehicle?.regNo || "Unassigned",
    busNumber: vehicle?.busNumber || "",
    vehicleStatus: vehicle ? resolveVehicleStatus(vehicle) : "Unknown",
    driverName: driver?.name || "Unassigned",
    driverPhone: driver?.phone || null,
    scheduledStartTime:
      t.scheduledStartTime ||
      (t.shift === "AM" ? route?.stops[0]?.time || "07:00" : "15:25"),
    expectedArrivalTime:
      t.expectedArrivalTime || (t.shift === "AM" ? "07:55" : "16:20"),
    actualArrivalTime: t.actualArrivalTime || t.endedAt || null,
    boardedCount,
    droppedCount,
    absentCount,
    totalStudents: routeStudents.length,
  };
}
