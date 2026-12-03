import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, pushNotification, readDb } from "@/lib/db";
import { getDriverProfileChanges, isPoliceVerificationComplete } from "@/lib/driver-profile";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const db = (await readDb());
  const drv = db.drivers.find((d) => d.id === id);
  if (!drv) return jsonErr(req, "Driver not found", 404);
  const response = jsonOk(req, { driver: drv, profile: db.driverProfiles?.[id] ?? {} });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const profile = getDriverProfileChanges(body.profile);

  const res = (await mutateDb((db) => {
    const drv = db.drivers.find((d) => d.id === id);
    if (!drv) return null;

    if (typeof body.fullName === "string" && body.fullName.trim()) drv.name = body.fullName.trim();
    if (typeof body.name === "string" && body.name.trim()) drv.name = body.name.trim();
    if (body.email !== undefined) drv.email = body.email ? String(body.email).trim().toLowerCase() : undefined;
    if (typeof body.phone === "string" && body.phone.trim()) drv.phone = body.phone.trim();
    if (typeof body.licenceNo === "string") drv.licenceNo = body.licenceNo.trim();
    if (typeof body.licenceExpiry === "string" && body.licenceExpiry) drv.licenceExpiry = body.licenceExpiry;
    if (typeof body.employeeId === "string") drv.employeeId = body.employeeId.trim().toUpperCase();
    for (const key of ["address", "badgeNo", "badgeExpiry", "policeExpiry", "medicalExpiry"] as const) {
      if (typeof body[key] === "string") drv[key] = body[key].trim();
    }
    if (profile.policeVerificationStatus !== undefined) {
      drv.policeVerified = isPoliceVerificationComplete(profile.policeVerificationStatus) ? "Done" : "Pending";
    }
    if (body.active !== undefined) drv.active = Boolean(body.active);

    if (body.vehicleId !== undefined) {
      const nextVehId = body.vehicleId ? String(body.vehicleId) : null;
      // Clear previous assignment
      db.vehicles.forEach((v) => {
        if (v.driverId === drv.id) v.driverId = null;
      });
      drv.vehicleId = nextVehId;
      if (nextVehId) {
        const v = db.vehicles.find((x) => x.id === nextVehId);
        if (v) v.driverId = drv.id;
      }
    }

    if (body.routeId !== undefined) {
      const nextRouteId = body.routeId ? String(body.routeId) : null;
      db.routes.forEach((r) => {
        if (r.driverId === drv.id) r.driverId = null;
      });
      drv.routeId = nextRouteId;
      if (nextRouteId) {
        const r = db.routes.find((x) => x.id === nextRouteId);
        if (r) r.driverId = drv.id;
      }
    }

    (db.driverProfiles ??= {})[id] = {
      ...db.driverProfiles?.[id], ...profile, updatedAt: new Date().toISOString(), updatedBy: auth.user.fullName,
    };
    pushActivity(db, {
      type: "driver_updated",
      title: "Driver updated",
      description: `${drv.name} (${drv.active !== false ? "Active" : "Inactive"})`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: "driver",
      title: "Driver profile updated",
      message: `${drv.name}'s driver profile / assignment was updated.`,
    });

    return drv;
  }));

  if (!res) return jsonErr(req, "Driver not found", 404);
  return jsonOk(req, { driver: res, message: `Updated driver ${res.name}` });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const ok = (await mutateDb((db) => {
    const idx = db.drivers.findIndex((d) => d.id === id);
    if (idx === -1) return false;
    const [removed] = db.drivers.splice(idx, 1);
    if (db.driverProfiles) delete db.driverProfiles[id];
    db.vehicles.forEach((v) => {
      if (v.driverId === id) v.driverId = null;
    });
    db.routes.forEach((r) => {
      if (r.driverId === id) r.driverId = null;
    });
    pushActivity(db, {
      type: "driver_updated",
      title: "Driver removed",
      description: `Removed driver ${removed.name}`,
      actor: auth.user.fullName,
    });
    return true;
  }));

  if (!ok) return jsonErr(req, "Driver not found", 404);
  return jsonOk(req, { message: "Driver deleted" });
}
