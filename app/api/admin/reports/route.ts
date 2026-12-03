import { type NextRequest } from "next/server";
import { requireRole, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { daysUntil, readDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const routeFilter = req.nextUrl.searchParams.get("routeId") || "all";
  const roleFilter = req.nextUrl.searchParams.get("role") || "all";

  const filteredRoutes =
    routeFilter === "all" ? db.routes : db.routes.filter((r) => r.id === routeFilter);

  const studentsByRoute = filteredRoutes.map((r) => {
    const veh = db.vehicles.find((v) => v.id === r.vehicleId) || null;
    const drv = db.drivers.find((d) => d.id === (r.driverId || veh?.driverId)) || null;
    const activeStudents = db.students.filter((s) => s.active && s.routeId === r.id);
    const totalStudents = db.students.filter((s) => s.routeId === r.id).length;
    const capacity = veh?.seatsPermitted || 0;
    const utilizationPct = capacity > 0 ? Math.round((activeStudents.length / capacity) * 100) : 0;

    return {
      routeId: r.id,
      routeName: r.name,
      active: r.active !== false,
      vehicleRegNo: veh?.regNo || "Unassigned",
      driverName: drv?.name || "Unassigned",
      stopsCount: r.stops.length,
      activeStudents: activeStudents.length,
      totalStudents,
      capacity,
      utilizationPct,
    };
  });

  const driverReports = db.drivers.map((d) => {
    const veh = db.vehicles.find((v) => v.id === d.vehicleId || v.driverId === d.id) || null;
    const rt = db.routes.find((r) => r.id === d.routeId || r.driverId === d.id || (veh && r.vehicleId === veh.id)) || null;
    const tripsCount = db.trips.filter((t) => t.driverId === d.id).length;
    return {
      id: d.id,
      name: d.name,
      phone: d.phone,
      email: d.email || "",
      licenceNo: d.licenceNo,
      licenceExpiry: d.licenceExpiry,
      licenceDaysLeft: daysUntil(d.licenceExpiry),
      policeVerified: d.policeVerified,
      vehicleRegNo: veh?.regNo || "Unassigned",
      routeName: rt?.name || "Unassigned",
      tripsCount,
      active: d.active !== false,
    };
  });

  const vehicleReports = db.vehicles.map((v) => {
    const drv = db.drivers.find((d) => d.id === v.driverId) || null;
    const rt = db.routes.find((r) => r.id === v.routeId || r.vehicleId === v.id) || null;
    const openMaint = (db.jobs || []).filter((m) => m.vehicleId === v.id && m.status !== "Closed").length;
    const fuelCount = (db.fuel || []).filter((f) => f.vehicleId === v.id).length;
    return {
      id: v.id,
      regNo: v.regNo,
      type: v.type,
      ownership: v.ownership,
      capacity: v.seatsPermitted,
      driverName: drv?.name || "Unassigned",
      routeName: rt?.name || "Unassigned",
      odo: v.odo,
      fcExpiry: v.fcExpiry,
      insuranceExpiry: v.insuranceExpiry,
      inWorkshop: v.inWorkshop,
      active: v.active !== false && !v.inWorkshop,
      openMaintenance: openMaint,
      fuelLogsCount: fuelCount,
    };
  });

  const roles: Array<"admin" | "transport_admin" | "transport_supervisor" | "ops" | "driver" | "parent"> = [
    "admin",
    "transport_admin",
    "transport_supervisor",
    "ops",
    "driver",
    "parent",
  ];
  const userSummaryByRole = roles.map((role) => {
    const list = db.users.filter((u) => u.role === role);
    return {
      role,
      total: list.length,
      active: list.filter((u) => u.active).length,
      inactive: list.filter((u) => !u.active).length,
    };
  });

  const usersList = db.users
    .filter((u) => roleFilter === "all" || u.role === roleFilter)
    .map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      phone: u.phone ?? "",
      active: u.active,
      createdAt: u.createdAt,
    }));

  return jsonOk(req, {
    generatedAt: new Date().toISOString(),
    summary: {
      totalStudents: db.students.length,
      activeStudents: db.students.filter((s) => s.active).length,
      unassignedStudents: db.students.filter((s) => s.active && !s.routeId).length,
      totalDrivers: db.drivers.length,
      activeDrivers: db.drivers.filter((d) => d.active !== false).length,
      totalVehicles: db.vehicles.length,
      activeVehicles: db.vehicles.filter((v) => v.active !== false && !v.inWorkshop).length,
      activeRoutes: db.routes.filter((r) => r.active !== false).length,
      totalUsers: db.users.length,
      activeUsers: db.users.filter((u) => u.active).length,
      inactiveUsers: db.users.filter((u) => !u.active).length,
      totalTrips: db.trips.length,
    },
    routesFilterOptions: db.routes.map((r) => ({ id: r.id, name: r.name })),
    studentsByRoute,
    driverReports,
    vehicleReports,
    userSummaryByRole,
    usersList,
  });
}
