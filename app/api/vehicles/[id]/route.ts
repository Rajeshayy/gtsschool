import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, pushNotification, readDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const v = (await readDb()).vehicles.find((x) => x.id === id);
  if (!v) return jsonErr(req, "Vehicle not found", 404);
  return jsonOk(req, { vehicle: v });
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  if (body.routeId) {
    const db = (await readDb());
    const route = db.routes.find(route => route.id === String(body.routeId));
    if (!route || route.active === false) return jsonErr(req, "Select an existing active route.", 400);
    if (route.vehicleId && route.vehicleId !== id) return jsonErr(req, "This route is assigned to another vehicle. Unassign it first.", 409);
    if (db.vehicles.some(vehicle => vehicle.id !== id && vehicle.routeId === route.id)) return jsonErr(req, "This route is assigned to another vehicle. Unassign it first.", 409);
  }


  const res = (await mutateDb((db) => {
    const v = db.vehicles.find((x) => x.id === id);
    if (!v) return null;

    if (typeof body.regNo === "string" && body.regNo.trim()) v.regNo = body.regNo.trim().toUpperCase();
    if (typeof body.vehicleNumber === "string" && body.vehicleNumber.trim()) v.regNo = body.vehicleNumber.trim().toUpperCase();
    if (["Bus", "Tempo Traveller", "Van"].includes(body.type)) v.type = body.type;
    if (body.seatsPermitted != null || body.capacity != null) {
      const cap = Number(body.seatsPermitted ?? body.capacity);
      if (cap > 0) v.seatsPermitted = cap;
    }
    if (typeof body.attendant === "string") v.attendant = body.attendant.trim();
    if (body.active !== undefined) {
      const active = Boolean(body.active);
      v.active = active;
      v.inWorkshop = !active;
    }

    if (body.driverId !== undefined) {
      const nextDriver = body.driverId ? String(body.driverId) : null;
      db.drivers.forEach((d) => {
        if (d.vehicleId === v.id) d.vehicleId = null;
      });
      v.driverId = nextDriver;
      if (nextDriver) {
        const d = db.drivers.find((x) => x.id === nextDriver);
        if (d) d.vehicleId = v.id;
      }
    }

    if (body.routeId !== undefined) {
      const nextRoute = body.routeId ? String(body.routeId) : null;
      db.routes.forEach((r) => {
        if (r.vehicleId === v.id) r.vehicleId = null;
      });
      v.routeId = nextRoute;
      if (nextRoute) {
        const r = db.routes.find((x) => x.id === nextRoute);
        if (r) r.vehicleId = v.id;
      }
    }

    pushActivity(db, {
      type: "vehicle_updated",
      title: "Vehicle updated",
      description: `${v.regNo} (${v.active !== false && !v.inWorkshop ? "Active" : "Inactive / Workshop"})`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: "vehicle",
      title: "Vehicle updated",
      message: `${v.regNo} status/assignment was updated.`,
    });

    return v;
  }));

  if (!res) return jsonErr(req, "Vehicle not found", 404);
  return jsonOk(req, { vehicle: res, message: `Updated vehicle ${res.regNo}` });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const ok = (await mutateDb((db) => {
    const idx = db.vehicles.findIndex((x) => x.id === id);
    if (idx === -1) return false;
    const [removed] = db.vehicles.splice(idx, 1);
    db.routes.forEach((r) => {
      if (r.vehicleId === id) r.vehicleId = null;
    });
    db.drivers.forEach((d) => {
      if (d.vehicleId === id) d.vehicleId = null;
    });
    pushActivity(db, {
      type: "vehicle_updated",
      title: "Vehicle removed",
      description: `Removed vehicle ${removed.regNo}`,
      actor: auth.user.fullName,
    });
    return true;
  }));

  if (!ok) return jsonErr(req, "Vehicle not found", 404);
  return jsonOk(req, { message: "Vehicle deleted" });
}
