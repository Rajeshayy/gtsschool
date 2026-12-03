import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { hashPassword } from "@/lib/auth/password";
import {
  PREMIA_SCHOOL_ID,
  addDaysIST,
  isDriverLicenseExpired,
  mutateDb,
  pushActivity,
  pushNotification,
  readDb,
  resolveVehicleStatus,
  todayIST,
} from "@/lib/db";
import type { DriverAvailabilityStatus, DriverRecord, UserRecord } from "@/lib/db/types";
import { TRANSPORT_ALLOWED_ROLES, enrichDriver } from "@/lib/transport/helpers";
import { driverProfileSummary, getDriverProfileChanges, isPoliceVerificationComplete } from "@/lib/driver-profile";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

const VALID_DRIVER_STATUS: DriverAvailabilityStatus[] = [
  "Available",
  "On Trip",
  "Off Duty",
  "Inactive",
];

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const statusFilter = req.nextUrl.searchParams.get("status") || "all";

  const drivers = db.drivers
    .map((d) => ({ ...enrichDriver(d, db), ...driverProfileSummary(db.driverProfiles?.[d.id]) }))
    .filter((d) => {
      if (statusFilter !== "all" && d.availabilityStatus !== statusFilter) return false;
      if (
        q &&
        !`${d.name} ${d.employeeId} ${d.email || ""} ${d.phone} ${d.licenceNo} ${d.assignedVehicleRegNo || ""} ${d.vendor || ""} ${d.city || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

  return jsonOk(req, { drivers });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const profile = getDriverProfileChanges(body.profile);
  const name = String(body.fullName || body.name || "").trim();
  const employeeId = String(body.employeeId || "").trim().toUpperCase();
  const email = String(body.email || body.loginEmail || "").trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";
  const phone = String(body.phone || "").trim();
  const address = String(body.address || "").trim();
  const experience = String(body.experience || "").trim();
  const licenceNo = String(body.licenceNo || body.licenseNumber || "").trim();
  const licenceExpiry = String(body.licenceExpiry || body.licenseExpiry || addDaysIST(todayIST(), 365));
  const vehicleId = body.vehicleId ? String(body.vehicleId) : null;
  const routeId = body.routeId ? String(body.routeId) : null;
  const availabilityStatus: DriverAvailabilityStatus = VALID_DRIVER_STATUS.includes(
    body.availabilityStatus
  )
    ? body.availabilityStatus
    : "Available";

  // Validate required Driver details
  if (!name || !phone || !licenceNo) {
    return jsonErr(req, "Full name, phone number, and driving license number are required.");
  }

  // Validate Email
  if (!email) {
    return jsonErr(req, "Login email address is required.");
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return jsonErr(req, "Invalid email address format.");
  }

  // Validate Password
  if (!password) {
    return jsonErr(req, "Password is required for driver account creation.");
  }
  if (password.length < 6) {
    return jsonErr(req, "Password must be at least 6 characters long.");
  }
  if (confirmPassword && password !== confirmPassword) {
    return jsonErr(req, "Passwords do not match.");
  }

  const today = todayIST();
  const res = (await mutateDb((db) => {
    // Check for email uniqueness across db.users and db.drivers
    const emailInUsers = db.users.some((u) => u.email.toLowerCase() === email.toLowerCase());
    const emailInDrivers = db.drivers.some(
      (d) => d.email && d.email.toLowerCase() === email.toLowerCase()
    );
    if (emailInUsers || emailInDrivers) {
      return { error: "This email is already registered.", status: 400 };
    }

    if (vehicleId) {
      const veh = db.vehicles.find((v) => v.id === vehicleId);
      if (!veh) return { error: "Selected bus not found.", status: 404 };
      const vStatus = resolveVehicleStatus(veh);
      if (
        (vStatus === "Active" || vStatus === "In Service") &&
        isDriverLicenseExpired(licenceExpiry)
      ) {
        return {
          error: `Cannot assign driver ${name} to active bus ${veh.regNo} — driving license expired on ${licenceExpiry}.`,
          status: 400,
        };
      }
    }

    const userId = crypto.randomUUID();
    const driverId = `drv-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const isActive = availabilityStatus !== "Inactive";

    // 1. Create User account with role = 'driver'
    const userRecord: UserRecord = {
      id: userId,
      fullName: name,
      email,
      passwordHash: hashPassword(password),
      role: "driver",
      schoolId: PREMIA_SCHOOL_ID,
      phone: phone || null,
      vehicleId,
      active: isActive,
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(userRecord);

    // 2. Create Driver record linked to User account via userId
    const driverRecord: DriverRecord = {
      id: driverId,
      userId,
      employeeId: employeeId || `EMP-${String(db.drivers.length + 1).padStart(3, "0")}`,
      schoolId: PREMIA_SCHOOL_ID,
      name,
      email,
      phone,
      address,
      experience,
      licenceNo,
      licenceExpiry,
      badgeNo: String(body.badgeNo || ""),
      badgeExpiry: typeof body.badgeExpiry === "string" ? body.badgeExpiry.trim() : addDaysIST(today, 365),
      policeVerified: profile.policeVerificationStatus !== undefined
        ? (isPoliceVerificationComplete(profile.policeVerificationStatus) ? "Done" : "Pending")
        : body.policeVerified === "Pending" ? "Pending" : "Done",
      policeExpiry: typeof body.policeExpiry === "string" ? body.policeExpiry : addDaysIST(today, 365),
      medicalExpiry: typeof body.medicalExpiry === "string" ? body.medicalExpiry : addDaysIST(today, 365),
      vehicleId,
      routeId,
      availabilityStatus,
      active: isActive,
    };
    db.drivers.push(driverRecord);
    (db.driverProfiles ??= {})[driverId] = {
      ...profile,
      createdAt: now,
      createdBy: auth.user.fullName,
      updatedAt: now,
      updatedBy: auth.user.fullName,
    };

    // 3. Update vehicle / route assignments
    if (vehicleId) {
      db.vehicles.forEach((v) => {
        if (v.driverId === driverId) v.driverId = null;
      });
      const veh = db.vehicles.find((v) => v.id === vehicleId);
      if (veh) veh.driverId = driverId;
    }
    if (routeId) {
      db.routes.forEach((r) => {
        if (r.driverId === driverId) r.driverId = null;
      });
      const rt = db.routes.find((r) => r.id === routeId);
      if (rt) rt.driverId = driverId;
    }

    // 4. Audit & notification logs
    pushActivity(db, {
      type: "driver_added",
      title: "Driver account created",
      description: `${driverRecord.name} (${driverRecord.employeeId}) registered as DRIVER with email ${email}`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: "driver",
      title: "Driver added",
      message: `${driverRecord.name} joined transport roster with login credentials (${availabilityStatus}).`,
    });

    return { driver: enrichDriver(driverRecord, db) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(
    req,
    {
      driver: res.driver,
      message: `Driver account for ${res.driver.name} created successfully with login email ${res.driver.email}.`,
    },
    201
  );
}
