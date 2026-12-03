import type { NextRequest } from "next/server";
import { jsonOk, requireRole } from "@/lib/auth/session";
import { readDb } from "@/lib/db";
import { saveVehicleDocumentProfile, vehicleDocumentError } from "@/lib/transport/vehicle-document-store";
import { getVehicleDocumentRows, summarizeVehicleDocuments, VEHICLE_DOCUMENT_ROLES } from "@/lib/transport/vehicle-documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  const db = (await readDb());
  const vehicles = getVehicleDocumentRows(db, auth.user.schoolId);
  const drivers = db.drivers.filter(driver => driver.schoolId === auth.user.schoolId)
    .map(({ id, name, phone }) => ({ id, name, phone })).sort((a, b) => a.name.localeCompare(b.name));
  return jsonOk(req, { vehicles, drivers, summary: summarizeVehicleDocuments(vehicles), canReview: auth.user.role === "admin" });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  try {
    return jsonOk(req, (await saveVehicleDocumentProfile(auth.user, await req.json().catch(() => null))), 201);
  } catch (error) { return vehicleDocumentError(req, error); }
}
