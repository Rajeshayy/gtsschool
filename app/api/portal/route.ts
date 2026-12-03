import { type NextRequest } from "next/server";
import { getSessionUserFromRequest, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { readDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function normalizePhone(p?: string | null): string {
  return (p || "").replace(/\D/g, "").slice(-10);
}

export async function GET(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) return jsonErr(req, "Authentication required", 401);

  const db = (await readDb());
  const today = todayIST();
  const safeUser = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    phone: user.phone ?? null,
    vehicleId: user.vehicleId ?? null,
    schoolId: user.schoolId,
  };

  if (user.role === "parent") {
    const userPhone = normalizePhone(user.phone);
    const myStudents = db.students.filter(
      (s) =>
        s.active &&
        (s.parentUserId === user.id || (userPhone.length === 10 && normalizePhone(s.parentPhone) === userPhone))
    );
    const myStudentIds = new Set(myStudents.map((s) => s.id));
    const myRouteIds = new Set(myStudents.map((s) => s.routeId).filter(Boolean) as string[]);

    const myRoutes = db.routes.filter((r) => myRouteIds.has(r.id));
    const myVehicleIds = new Set(myRoutes.map((r) => r.vehicleId).filter(Boolean) as string[]);
    const myVehicles = db.vehicles.filter((v) => myVehicleIds.has(v.id)).map((v) => ({
      id: v.id,
      regNo: v.regNo,
      type: v.type,
      driverId: v.driverId,
      attendant: v.attendant,
      attendantPhone: v.attendantPhone,
    }));
    const myDrivers = db.drivers.filter((d) => myVehicles.some((v) => v.driverId === d.id)).map((d) => ({
      id: d.id,
      name: d.name,
      phone: d.phone,
    }));

    const myTrips = db.trips.filter((t) => t.date === today && myRouteIds.has(t.routeId));
    // Privacy rule #11: Parent sees bus live GPS ONLY while their child's trip is actively running
    const runningVehicleIds = new Set(
      myTrips.filter((t) => t.startedAt && !t.endedAt).map((t) => t.vehicleId)
    );
    const myTelemetry = db.telemetry.filter((tl) => runningVehicleIds.has(tl.vehicleId));

    const myLeaves = db.leaves.filter((l) => !l.cancelled && myStudentIds.has(l.studentId));
    const myNotices = db.notices.filter(
      (n) =>
        n.audience === "all" ||
        (n.routeId && myRouteIds.has(n.routeId)) ||
        (n.vehicleId && myVehicleIds.has(n.vehicleId))
    );
    const myComplaints = db.complaints.filter(
      (c) => c.raisedByUserId === user.id || (c.studentId && myStudentIds.has(c.studentId))
    );

    return jsonOk(req, {
      user: safeUser,
      today,
      school: {
        id: db.school.id,
        name: db.school.name,
        area: db.school.area,
        startTime: db.school.startTime,
        endTime: db.school.endTime,
        contactName: db.school.contactName,
        contactPhone: db.school.contactPhone,
      },
      students: myStudents,
      routes: myRoutes,
      vehicles: myVehicles,
      drivers: myDrivers,
      trips: myTrips,
      telemetry: myTelemetry,
      leaves: myLeaves,
      notices: myNotices,
      calendar: db.calendar,
      complaints: myComplaints,
    });
  }

  if (user.role === "driver") {
    const driver = db.drivers.find(
      (d) => d.userId === user.id || (user.email && d.email?.toLowerCase() === user.email.toLowerCase())
    );
    const activeVehicleId = driver?.vehicleId || user.vehicleId || null;
    const myVehicle = activeVehicleId ? db.vehicles.find((v) => v.id === activeVehicleId) || null : null;
    const myRoutes = driver?.routeId
      ? db.routes.filter((r) => r.id === driver.routeId || (myVehicle && r.vehicleId === myVehicle.id))
      : myVehicle
      ? db.routes.filter((r) => r.vehicleId === myVehicle.id)
      : [];
    const myRouteIds = new Set(myRoutes.map((r) => r.id));
    const myStudents = db.students.filter((s) => s.active && s.routeId && myRouteIds.has(s.routeId));
    const myStudentIds = new Set(myStudents.map((s) => s.id));
    const myTrips = db.trips.filter(
      (t) => (driver && t.driverId === driver.id) || (myVehicle && t.vehicleId === myVehicle.id)
    );
    const myChecks = myVehicle ? db.checks.filter((c) => c.date === today && c.vehicleId === myVehicle.id) : [];
    const myLeaves = db.leaves.filter((l) => !l.cancelled && myStudentIds.has(l.studentId));
    const myTelemetry = myVehicle ? db.telemetry.filter((tl) => tl.vehicleId === myVehicle.id) : [];
    const myFuel = myVehicle ? db.fuel.filter((f) => f.vehicleId === myVehicle.id) : [];
    const myJobs = myVehicle ? db.jobs.filter((j) => j.vehicleId === myVehicle.id) : [];
    const myComplaints = db.complaints.filter((c) => c.raisedByUserId === user.id || (myVehicle && c.vehicleId === myVehicle.id));

    return jsonOk(req, {
      user: safeUser,
      driverProfile: driver
        ? {
            id: driver.id,
            employeeId: driver.employeeId,
            name: driver.name,
            email: driver.email,
            phone: driver.phone,
            address: driver.address,
            experience: driver.experience,
            licenceNo: driver.licenceNo,
            licenceExpiry: driver.licenceExpiry,
            availabilityStatus: driver.availabilityStatus,
          }
        : null,
      today,
      school: {
        id: db.school.id,
        name: db.school.name,
        area: db.school.area,
        startTime: db.school.startTime,
        endTime: db.school.endTime,
        thresholds: db.school.thresholds,
      },
      allVehicles: myVehicle ? [{ id: myVehicle.id, regNo: myVehicle.regNo, type: myVehicle.type, inWorkshop: myVehicle.inWorkshop }] : [],
      vehicle: myVehicle,
      routes: myRoutes,
      students: myStudents,
      trips: myTrips,
      checks: myChecks,
      leaves: myLeaves,
      telemetry: myTelemetry,
      fuel: myFuel,
      jobs: myJobs,
      calendar: db.calendar,
      complaints: myComplaints,
    });
  }

  // Staff: School Admin (admin) & Transport Manager (ops)
  const sanitizedUsers =
    user.role === "admin"
      ? db.users.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          phone: u.phone ?? null,
          vehicleId: u.vehicleId ?? null,
          active: u.active,
          createdAt: u.createdAt,
        }))
      : undefined;

  return jsonOk(req, {
    user: safeUser,
    today,
    school: db.school,
    vehicles: db.vehicles,
    drivers: db.drivers,
    routes: db.routes,
    students: db.students,
    checks: db.checks,
    trips: db.trips,
    leaves: db.leaves,
    calendar: db.calendar,
    notices: db.notices,
    complaints: db.complaints,
    fuel: db.fuel,
    jobs: db.jobs,
    taps: db.taps,
    telemetry: db.telemetry,
    substitutes: db.substitutes,
    reports: db.reports,
    alerts: db.alerts,
    ...(sanitizedUsers ? { users: sanitizedUsers } : {}),
  });
}
