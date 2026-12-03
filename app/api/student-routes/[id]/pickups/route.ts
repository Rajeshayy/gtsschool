import type { NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { readDb, mutateDb, pushActivity } from "@/lib/db";

/** Positions are fractions along the route schematic, never arbitrary x/y or GPS values. */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return jsonErr(req, "Invalid pickup selection.");
  if (body?.position !== undefined) {
    const position = body.position;
    if (typeof position !== "number" || !Number.isFinite(position) || position < 0 || position > 1) {
      return jsonErr(req, "Select a point within the route line.");
    }
    if (body.lat !== undefined || body.lng !== undefined || body.x !== undefined || body.y !== undefined) {
      return jsonErr(req, "Only a position on the route line is accepted.");
    }
    const result = (await mutateDb(db => {
      const route = db.routes.find(route => route.id === id && route.active !== false);
      if (!route) return null;
      if (!route.pickupPoints) route.pickupPoints = [];
      const existing = route.pickupPoints.find(point => Math.abs(point.position - position) < 0.002);
      if (existing) return { route, pickup: existing };
      let index = route.pickupPoints.length + 1;
      while (route.stops.some(stop => stop.name === `${route.name} · Pickup ${index}`) || route.pickupPoints.some(point => point.name === `${route.name} · Pickup ${index}`)) index++;
      const pickup = { id: crypto.randomUUID(), name: `${route.name} · Pickup ${index}`, position };
      route.pickupPoints.push(pickup);
      pushActivity(db, { type: "route_updated", title: "Route pickup selected", description: `${pickup.name} selected on route map`, actor: auth.user.fullName });
      return { route, pickup };
    }));
    if (!result) return jsonErr(req, "Selected active route not found.", 404);
    return jsonOk(req, result);
  }
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const route = (await readDb()).routes.find(route => route.id === id && route.active !== false);
  if (!route) return jsonErr(req, "Selected active route not found.", 404);
  const pickup = route.stops.find(stop => stop.name === name) || route.pickupPoints?.find(point => point.name === name);
  if (!pickup) return jsonErr(req, "Pickup must be an existing stop on the selected route.");
  if ((body.lat !== undefined && (!("lat" in pickup) || body.lat !== pickup.lat)) || (body.lng !== undefined && (!("lng" in pickup) || body.lng !== pickup.lng))) {
    return jsonErr(req, "Pickup coordinates must match the selected route stop.");
  }
  return jsonOk(req, { route, pickup });
}
