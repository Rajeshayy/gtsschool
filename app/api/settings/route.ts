import { type NextRequest } from "next/server";
import { requireRole, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, readDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  const db = (await readDb());
  return jsonOk(req, { school: db.school });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const updated = (await mutateDb((db) => {
    if (typeof body.name === "string" && body.name.trim()) db.school.name = body.name.trim();
    if (typeof body.area === "string") db.school.area = body.area.trim();
    if (typeof body.address === "string") db.school.address = body.address.trim();
    if (typeof body.contactName === "string") db.school.contactName = body.contactName.trim();
    if (typeof body.contactPhone === "string") db.school.contactPhone = body.contactPhone.trim();
    if (typeof body.startTime === "string") db.school.startTime = body.startTime;
    if (typeof body.endTime === "string") db.school.endTime = body.endTime;
    if (body.thresholds && typeof body.thresholds === "object") {
      db.school.thresholds = {
        ...db.school.thresholds,
        ...body.thresholds,
      };
    }
    return db.school;
  }));

  return jsonOk(req, { school: updated, message: "School settings saved" });
}
