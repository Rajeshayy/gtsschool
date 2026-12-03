import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const routeId = String(body.routeId || "");
  const substituteVehicleId = body.substituteVehicleId ? String(body.substituteVehicleId) : null;
  const substituteDriverId = body.substituteDriverId ? String(body.substituteDriverId) : null;
  const attendant = typeof body.attendant === "string" ? body.attendant.trim() : "";
  const reason = String(body.reason || "Bus breakdown / workshop").trim();
  const scope = body.scope === "perm" ? "perm" : "today";
  const notify = body.notify !== false;

  if (!routeId) return jsonErr(req, "routeId is required");

  const today = todayIST();
  const res = (await mutateDb((db) => {
    const route = db.routes.find((r) => r.id === routeId);
    if (!route) return { error: "Route not found", status: 404 };

    const originalVehicleId = route.vehicleId;
    const targetVehicleId = substituteVehicleId || originalVehicleId;
    const vehicle = db.vehicles.find((v) => v.id === targetVehicleId);
    const driver = db.drivers.find((d) => d.id === (substituteDriverId || vehicle?.driverId));

    const sub = {
      id: `sub-${crypto.randomUUID().slice(0, 8)}`,
      date: today,
      routeId: route.id,
      originalVehicleId,
      substituteVehicleId,
      originalDriverId: vehicle?.driverId ?? null,
      substituteDriverId,
      attendant: attendant || vehicle?.attendant || "",
      reason,
      scope: scope as "today" | "perm",
      createdAt: new Date().toISOString(),
    };
    db.substitutes.unshift(sub);

    if (substituteVehicleId) {
      route.vehicleId = substituteVehicleId;
      // Update any un-ended trip today for this route
      db.trips.forEach((t) => {
        if (t.date === today && t.routeId === route.id && !t.endedAt) {
          t.vehicleId = substituteVehicleId;
          if (substituteDriverId) t.driverId = substituteDriverId;
        }
      });
    }
    if (vehicle && substituteDriverId) {
      vehicle.driverId = substituteDriverId;
    }
    if (vehicle && attendant) {
      vehicle.attendant = attendant;
    }

    if (notify) {
      const busText = vehicle ? vehicle.regNo : "a substitute bus";
      const drvText = driver ? ` (Driver: ${driver.name})` : "";
      db.notices.unshift({
        id: `ntc-${crypto.randomUUID().slice(0, 8)}`,
        schoolId: PREMIA_SCHOOL_ID,
        date: today,
        at: new Date().toISOString(),
        audience: "route",
        routeId: route.id,
        text: `Substitute update for ${route.name}: ${busText}${drvText} is running ${scope === "today" ? "for today only (reverts tomorrow)" : "going forward"}. Reason: ${reason}.`,
        by: auth.user.fullName,
        channel: "Push + WhatsApp",
      });
    }

    return { substitute: sub, route, notified: notify };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { ...res, message: "Substitute assigned & parents notified" }, 201);
}
