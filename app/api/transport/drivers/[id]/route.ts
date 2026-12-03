import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { hashPassword } from "@/lib/auth/password";
import {
  PREMIA_SCHOOL_ID,
  isDriverLicenseExpired,
  mutateDb,
  pushActivity,
  pushNotification,
  readDb,
  resolveVehicleStatus,
} from "@/lib/db";
import type { DriverAvailabilityStatus } from "@/lib/db/types";
import { getDriverProfileChanges, isPoliceVerificationComplete } from "@/lib/driver-profile";
import {
  TRANSPORT_ALLOWED_ROLES,
  enrichDriver,
  enrichTrip,
} from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

const VALID_DRIVER_STATUS: DriverAvailabilityStatus[] = [
  "Available",
  "On Trip",
  "Off Duty",
  "Inactive",
];

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const db = (await readDb());
  const drv = db.drivers.find((d) => d.id === id);
  if (!drv) return jsonErr(req, "Driver not found", 404);

  const tripHistory = db.trips
    .filter((t) => t.driverId === id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 25)
    .map((t) => enrichTrip(t, db));

  const response = jsonOk(req, {
    driver: enrichDriver(drv, db),
    profile: db.driverProfiles?.[id] ?? {},
    tripHistory,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const profile = getDriverProfileChanges(body.profile);

  const res = (await mutateDb((db) => {
    const drv = db.drivers.find((d) => d.id === id);
    if (!drv) return { error: "Driver not found", status: 404 };

    const nextExpiry =
      typeof body.licenceExpiry === "string" && body.licenceExpiry
        ? body.licenceExpiry
        : drv.licenceExpiry;
    const nextVehicleId =
      body.vehicleId !== undefined
        ? body.vehicleId
          ? String(body.vehicleId)
          : null
        : drv.vehicleId || null;

    if (nextVehicleId && (nextVehicleId !== drv.vehicleId || nextExpiry !== drv.licenceExpiry)) {
      const veh = db.vehicles.find((v) => v.id === nextVehicleId);
      if (!veh) return { error: "Selected bus not found.", status: 404 };
      const vStatus = resolveVehicleStatus(veh);
      if (
        (vStatus === "Active" || vStatus === "In Service") &&
        isDriverLicenseExpired(nextExpiry)
      ) {
        return {
          error: `Cannot assign driver ${drv.name} to active bus ${veh.regNo} — driving license expired on ${nextExpiry}.`,
          status: 400,
        };
      }
    }

    if (typeof body.fullName === "string" && body.fullName.trim()) {
      drv.name = body.fullName.trim();
    }
    if (typeof body.name === "string" && body.name.trim()) {
      drv.name = body.name.trim();
    }
    if (typeof body.employeeId === "string" && body.employeeId.trim()) {
      drv.employeeId = body.employeeId.trim().toUpperCase();
    }
    if (body.email !== undefined) {
      drv.email = body.email ? String(body.email).trim().toLowerCase() : undefined;
    }
    if (typeof body.phone === "string" && body.phone.trim()) {
      drv.phone = body.phone.trim();
    }
    if (typeof body.address === "string") {
      drv.address = body.address.trim();
    }
    if (typeof body.experience === "string") {
      drv.experience = body.experience.trim();
    }
    if (typeof body.licenceNo === "string") {
      drv.licenceNo = body.licenceNo.trim();
    }
    drv.licenceExpiry = nextExpiry;
    for (const key of ["badgeNo", "badgeExpiry", "policeExpiry", "medicalExpiry"] as const) {
      if (typeof body[key] === "string") drv[key] = body[key].trim();
    }
    if (profile.policeVerificationStatus !== undefined) {
      drv.policeVerified = isPoliceVerificationComplete(profile.policeVerificationStatus) ? "Done" : "Pending";
    } else if (body.policeVerified === "Done" || body.policeVerified === "Pending") {
      drv.policeVerified = body.policeVerified;
      if (db.driverProfiles?.[id]?.policeVerificationStatus !== undefined) {
        profile.policeVerificationStatus = body.policeVerified;
      }
    }

    // Handle Availability Status and Active / Inactive states
    if (VALID_DRIVER_STATUS.includes(body.availabilityStatus)) {
      drv.availabilityStatus = body.availabilityStatus;
      drv.active = body.availabilityStatus !== "Inactive";
    } else if (body.active !== undefined) {
      drv.active = Boolean(body.active);
      drv.availabilityStatus = drv.active ? "Available" : "Inactive";
    }

    // Vehicle reassignments
    if (body.vehicleId !== undefined) {
      db.vehicles.forEach((v) => {
        if (v.driverId === drv.id) v.driverId = null;
      });
      drv.vehicleId = nextVehicleId;
      if (nextVehicleId) {
        const veh = db.vehicles.find((v) => v.id === nextVehicleId);
        if (veh) veh.driverId = drv.id;
      }
    }

    // Route reassignments
    if (body.routeId !== undefined) {
      const nextRouteId = body.routeId ? String(body.routeId) : null;
      db.routes.forEach((r) => {
        if (r.driverId === drv.id) r.driverId = null;
      });
      drv.routeId = nextRouteId;
      if (nextRouteId) {
        const rt = db.routes.find((r) => r.id === nextRouteId);
        if (rt) rt.driverId = drv.id;
      }
    }

    // SYNC WITH LINKED USER ACCOUNT
    let linkedUser = drv.userId
      ? db.users.find((u) => u.id === drv.userId)
      : drv.email
      ? db.users.find((u) => u.email.toLowerCase() === drv.email?.toLowerCase())
      : null;

    const isActive = drv.active !== false && drv.availabilityStatus !== "Inactive";

    if (linkedUser) {
      drv.userId = linkedUser.id;
      linkedUser.active = isActive;
      linkedUser.fullName = drv.name;
      linkedUser.phone = drv.phone;
      linkedUser.vehicleId = drv.vehicleId || null;
      if (drv.email && drv.email !== linkedUser.email) {
        linkedUser.email = drv.email;
      }
      if (typeof body.password === "string" && body.password.length >= 6) {
        linkedUser.passwordHash = hashPassword(body.password);
      }
      linkedUser.updatedAt = new Date().toISOString();
    } else if (drv.email && typeof body.password === "string" && body.password.length >= 6) {
      // Create user account if credentials supplied during update
      const newUserId = crypto.randomUUID();
      const now = new Date().toISOString();
      const newUser = {
        id: newUserId,
        fullName: drv.name,
        email: drv.email,
        passwordHash: hashPassword(body.password),
        role: "driver" as const,
        schoolId: PREMIA_SCHOOL_ID,
        phone: drv.phone || null,
        vehicleId: drv.vehicleId || null,
        active: isActive,
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(newUser);
      drv.userId = newUserId;
    }

    (db.driverProfiles ??= {})[id] = {
      ...db.driverProfiles?.[id],
      ...profile,
      updatedAt: new Date().toISOString(),
      updatedBy: auth.user.fullName,
    };

    pushActivity(db, {
      type: "driver_updated",
      title: "Driver updated",
      description: `${drv.name} · ${drv.availabilityStatus || "Available"} (Account: ${isActive ? "ACTIVE" : "INACTIVE"})`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: "driver",
      title: "Driver status / profile changed",
      message: `${drv.name} updated (${drv.availabilityStatus || "Available"}).`,
    });

    return { driver: enrichDriver(drv, db) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { driver: res.driver, message: `Updated driver ${res.driver.name}` });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const removed = (await mutateDb((db) => {
    const idx = db.drivers.findIndex((d) => d.id === id);
    if (idx === -1) return null;
    const [rem] = db.drivers.splice(idx, 1);
    if (db.driverProfiles) delete db.driverProfiles[id];

    // Unassign vehicles and routes
    db.vehicles.forEach((v) => {
      if (v.driverId === id) v.driverId = null;
    });
    db.routes.forEach((r) => {
      if (r.driverId === id) r.driverId = null;
    });

    // Deactivate linked user account if exists
    if (rem.userId) {
      const u = db.users.find((user) => user.id === rem.userId);
      if (u) {
        u.active = false;
        u.updatedAt = new Date().toISOString();
      }
    } else if (rem.email) {
      const u = db.users.find((user) => user.email.toLowerCase() === rem.email?.toLowerCase());
      if (u) {
        u.active = false;
        u.updatedAt = new Date().toISOString();
      }
    }

    pushActivity(db, {
      type: "driver_updated",
      title: "Driver removed",
      description: `${rem.name} removed from transport roster and login deactivated`,
      actor: auth.user.fullName,
    });
    return rem;
  }));

  if (!removed) return jsonErr(req, "Driver not found", 404);
  return jsonOk(req, { message: `Removed driver ${removed.name}` });
}
