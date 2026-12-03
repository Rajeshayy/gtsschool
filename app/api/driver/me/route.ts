import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, readDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const driver = db.drivers.find(
    (d) =>
      d.userId === auth.user.id ||
      (auth.user.email && d.email?.toLowerCase() === auth.user.email.toLowerCase())
  );

  if (!driver) {
    return jsonErr(req, "Driver profile not linked to user account.", 404);
  }

  const assignedVehicle =
    db.vehicles.find(
      (v) =>
        v.id === driver.vehicleId ||
        v.driverId === driver.id ||
        (auth.user.vehicleId && v.id === auth.user.vehicleId)
    ) || null;

  const assignedRoute =
    db.routes.find(
      (r) =>
        r.id === driver.routeId ||
        r.driverId === driver.id ||
        (assignedVehicle && r.vehicleId === assignedVehicle.id)
    ) || null;

  const students = assignedRoute
    ? db.students.filter((s) => s.active && s.routeId === assignedRoute.id)
    : [];

  const trips = db.trips
    .filter(
      (t) =>
        t.driverId === driver.id || (assignedVehicle && t.vehicleId === assignedVehicle.id)
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const checks = assignedVehicle
    ? db.checks.filter((c) => c.vehicleId === assignedVehicle.id)
    : [];

  const notifications = (db.notifications || [])
    .filter((n) => n.category === "driver" || n.category === "trip" || n.category === "alert")
    .slice(-20)
    .reverse();

  return jsonOk(req, {
    driver: {
      id: driver.id,
      userId: driver.userId || auth.user.id,
      name: driver.name,
      employeeId: driver.employeeId || `DRV-${driver.id.slice(0, 6)}`,
      email: driver.email || auth.user.email,
      phone: driver.phone,
      address: driver.address || "",
      experience: driver.experience || "",
      licenceNo: driver.licenceNo,
      licenceExpiry: driver.licenceExpiry,
      badgeNo: driver.badgeNo || "",
      availabilityStatus: driver.availabilityStatus || "Available",
      active: driver.active !== false,
      role: "driver",
      schoolName: db.school.name,
    },
    vehicle: assignedVehicle,
    route: assignedRoute,
    students,
    trips,
    checks,
    notifications,
    today: todayIST(),
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const res = (await mutateDb((db) => {
    const driver = db.drivers.find(
      (d) =>
        d.userId === auth.user.id ||
        (auth.user.email && d.email?.toLowerCase() === auth.user.email.toLowerCase())
    );
    if (!driver) return { error: "Driver profile not found", status: 404 };

    if (typeof body.phone === "string" && body.phone.trim()) {
      driver.phone = body.phone.trim();
      const u = db.users.find((user) => user.id === auth.user.id);
      if (u) u.phone = driver.phone;
    }
    if (typeof body.address === "string") {
      driver.address = body.address.trim();
    }
    if (["Available", "On Trip", "Off Duty"].includes(body.availabilityStatus)) {
      driver.availabilityStatus = body.availabilityStatus;
    }

    return { driver };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { driver: res.driver, message: "Profile updated successfully." });
}
