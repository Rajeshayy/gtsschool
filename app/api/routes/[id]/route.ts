import { FIXED_ROUTES_MESSAGE } from "@/lib/db/student-routes";
import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, readDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const rt = (await readDb()).routes.find((r) => r.id === id);
  if (!rt) return jsonErr(req, "Route not found", 404);
  return jsonOk(req, { route: rt });
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const res = (await mutateDb((db) => {
    const rt = db.routes.find((r) => r.id === id);
    if (!rt) return null;

    if (typeof body.startLocation === "string") rt.startLocation = body.startLocation.trim();
    if (typeof body.endLocation === "string") rt.endLocation = body.endLocation.trim();
    if (body.vehicleId !== undefined) rt.vehicleId = body.vehicleId ? String(body.vehicleId) : null;
    if (body.driverId !== undefined) rt.driverId = body.driverId ? String(body.driverId) : null;
    if (body.additionalPassengers !== undefined) rt.additionalPassengers = Number(body.additionalPassengers);
    if (Array.isArray(body.stops)) {
      rt.stops = body.stops.map((s: Record<string, unknown>, i: number) => ({
        id: typeof s.id === "string" && s.id ? s.id : `stp-${crypto.randomUUID().slice(0, 6)}`,
        name: String(s.name || `Stop ${i + 1}`).trim(),
        time: String(s.time || "07:00"),
        pmTime: String(s.pmTime || "15:45"),
        lat: Number(s.lat ?? 0),
        lng: Number(s.lng ?? 0),
      }));
    }

    pushActivity(db, {
      type: "route_updated",
      title: "Route updated",
      description: `${rt.name} (${rt.active !== false ? "Active" : "Inactive"})`,
      actor: auth.user.fullName,
    });
    return rt;
  }));

  if (!res) return jsonErr(req, "Route not found", 404);
  return jsonOk(req, { route: res, message: `Updated route ${res.name}` });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  return jsonErr(req, FIXED_ROUTES_MESSAGE, 409);
}
