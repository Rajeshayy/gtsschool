import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, addDaysIST, mutateDb, pushActivity, pushNotification, readDb, todayIST } from "@/lib/db";
import { driverProfileSummary, getDriverProfileChanges, isPoliceVerificationComplete } from "@/lib/driver-profile";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const drivers = db.drivers.map((d) => {
    const vehicle = db.vehicles.find((v) => v.id === d.vehicleId || v.driverId === d.id) || null;
    const route = db.routes.find((r) => r.id === d.routeId || r.driverId === d.id || (vehicle && r.vehicleId === vehicle.id)) || null;
    return {
      ...d,
      ...driverProfileSummary(db.driverProfiles?.[d.id]),
      active: d.active !== false,
      assignedVehicleId: vehicle?.id || null,
      assignedVehicleRegNo: vehicle?.regNo || null,
      assignedRouteId: route?.id || null,
      assignedRouteName: route?.name || null,
    };
  });

  return jsonOk(req, { drivers });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const profile = getDriverProfileChanges(body.profile);
  const name = String(body.fullName || body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const licenceNo = String(body.licenceNo || "").trim();
  const licenceExpiry = String(body.licenceExpiry ?? addDaysIST(todayIST(), 365));
  const vehicleId = body.vehicleId ? String(body.vehicleId) : null;
  const routeId = body.routeId ? String(body.routeId) : null;
  const active = body.active !== false;

  if (!name || !phone) {
    return jsonErr(req, "Full name and phone number are required.");
  }

  const today = todayIST();
  const driver = (await mutateDb((db) => {
    const id = `drv-${crypto.randomUUID().slice(0, 8)}`;
    const record = {
      id,
      driverType: body.driverType === "virtual" ? "virtual" as const : "standard" as const,
      schoolId: PREMIA_SCHOOL_ID,
      name,
      employeeId: typeof body.employeeId === "string" ? body.employeeId.trim().toUpperCase() : undefined,
      address: typeof body.address === "string" ? body.address.trim() : undefined,
      email: email || undefined,
      phone,
      licenceNo,
      licenceExpiry,
      badgeNo: String(body.badgeNo || ""),
      badgeExpiry: String(body.badgeExpiry ?? addDaysIST(today, 365)),
      policeVerified: (profile.policeVerificationStatus === undefined
        ? body.policeVerified !== "Pending"
        : isPoliceVerificationComplete(profile.policeVerificationStatus)) ? "Done" as const : "Pending" as const,
      policeExpiry: String(body.policeExpiry ?? addDaysIST(today, 365)),
      medicalExpiry: String(body.medicalExpiry ?? addDaysIST(today, 365)),
      vehicleId,
      routeId,
      active,
    };
    db.drivers.push(record);
    const now = new Date().toISOString();
    (db.driverProfiles ??= {})[id] = {
      ...profile, createdAt: now, createdBy: auth.user.fullName, updatedAt: now, updatedBy: auth.user.fullName,
    };

    if (vehicleId) {
      const v = db.vehicles.find((x) => x.id === vehicleId);
      if (v) v.driverId = id;
    }
    if (routeId) {
      const r = db.routes.find((x) => x.id === routeId);
      if (r) r.driverId = id;
    }

    pushActivity(db, {
      type: "driver_added",
      title: "Driver added",
      description: `${record.name} (${record.phone}) added to fleet`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: "driver",
      title: "Driver added",
      message: `${record.name} was added by ${auth.user.fullName}.`,
    });
    return record;
  }));

  return jsonOk(req, { driver, message: `Added driver ${driver.name}` }, 201);
}
