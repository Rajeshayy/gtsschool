import type { NextRequest } from "next/server";
import { jsonOk, requireRole } from "@/lib/auth/session";
import { readDb } from "@/lib/db";
import { documentKinds, getVehicleDocumentRows, VEHICLE_DOCUMENT_ROLES } from "@/lib/transport/vehicle-documents";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  const alerts = getVehicleDocumentRows((await readDb()), auth.user.schoolId).flatMap(vehicle =>
    vehicle.documents.filter(document => document.expiryStatus === "Expired").map(document => ({
      id: document.id, vehicleId: vehicle.id, regNo: vehicle.regNo,
      name: document.name, label: documentKinds[document.kind].label, expiryDate: document.expiryDate,
    }))
  );
  return jsonOk(req, { alerts });
}
