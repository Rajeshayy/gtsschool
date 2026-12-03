import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const vehicleId = String(body.vehicleId || "").trim();
  if (!vehicleId) return jsonErr(req, "vehicleId is required");

  const updated = (await mutateDb((db) => {
    const vehicle = db.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return null;
    const u = db.users.find((x) => x.id === auth.user.id);
    if (u) {
      u.vehicleId = vehicle.id;
      u.updatedAt = new Date().toISOString();
    }
    return vehicle;
  }));

  if (!updated) return jsonErr(req, "Vehicle not found", 404);
  return jsonOk(req, { vehicleId: updated.id, regNo: updated.regNo });
}
