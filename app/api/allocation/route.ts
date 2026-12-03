import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { daysUntil, mutateDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const routeId = String(body.routeId || "");
  const vehicleId = String(body.vehicleId || "");
  const override = Boolean(body.override);

  if (!routeId || !vehicleId) return jsonErr(req, "routeId and vehicleId are required");

  const res = (await mutateDb((db) => {
    const route = db.routes.find((r) => r.id === routeId);
    const vehicle = db.vehicles.find((v) => v.id === vehicleId);
    if (!route) return { error: "Route not found", status: 404 };
    if (!vehicle) return { error: "Bus not found", status: 404 };

    // Rule 10: Expired FC or Permit or in workshop marks bus unusable
    if (vehicle.inWorkshop) {
      return { error: `${vehicle.regNo} is marked in workshop and cannot be allocated.`, status: 400 };
    }
    if (daysUntil(vehicle.fcExpiry) < 0 || daysUntil(vehicle.permitExpiry) < 0) {
      return {
        error: `${vehicle.regNo} has expired Fitness (FC) or Permit papers and is unusable until renewed.`,
        status: 400,
      };
    }

    // Rule 3: Seat capacity (students + additionalPassengers)
    const studentsCount = db.students.filter((s) => s.active && s.routeId === route.id).length;
    const need = studentsCount + (route.additionalPassengers || 0);
    const allowed = Math.floor(vehicle.seatsPermitted * ((db.school.routingReq.seatFillPercent || 100) / 100));

    if (need > allowed) {
      if (auth.user.role !== "admin") {
        return {
          error: `Seat overload: ${route.name} needs ${need} seats (${studentsCount} students + ${route.additionalPassengers} additionalPassengers) but ${vehicle.regNo} only allows ${allowed} seats. Only School Admin can override.`,
          status: 403,
        };
      }
      if (!override) {
        return {
          requiresOverride: true,
          error: `Overload warning: ${route.name} needs ${need} seats, ${vehicle.regNo} permits ${allowed}. Confirm School Admin override to save.`,
          status: 409,
        };
      }
    }

    route.vehicleId = vehicle.id;
    return { route, vehicle, need, allowed };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Allocation failed", res.status || 400);
  return jsonOk(req, res);
}
