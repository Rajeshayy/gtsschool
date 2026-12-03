import type { NextRequest } from "next/server";
import { jsonOk, requireRole } from "@/lib/auth/session";
import { readDb } from "@/lib/db";
import { saveVehicleDocumentProfile, uploadVehicleDocument, vehicleDocumentDetail, vehicleDocumentError } from "@/lib/transport/vehicle-document-store";
import { VEHICLE_DOCUMENT_ROLES } from "@/lib/transport/vehicle-documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  try {
    const db = (await readDb());
    const result = vehicleDocumentDetail(db, auth.user, (await params).id);
    const drivers = db.drivers.filter(driver => driver.schoolId === auth.user.schoolId)
      .map(({ id, name, phone }) => ({ id, name, phone })).sort((a, b) => a.name.localeCompare(b.name));
    return jsonOk(req, { ...result, drivers, canReview: auth.user.role === "admin" });
  } catch (error) { return vehicleDocumentError(req, error); }
}

export async function PUT(req: NextRequest, { params }: Context) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  try {
    return jsonOk(req, (await saveVehicleDocumentProfile(auth.user, await req.json().catch(() => null), (await params).id)));
  } catch (error) { return vehicleDocumentError(req, error); }
}

export async function POST(req: NextRequest, { params }: Context) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  try {
    const document = await uploadVehicleDocument(req, auth.user, (await params).id);
    return jsonOk(req, { document }, 201);
  } catch (error) { return vehicleDocumentError(req, error); }
}
