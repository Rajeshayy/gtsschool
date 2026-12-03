import { NextResponse, type NextRequest } from "next/server";
import { jsonErr, requireRole } from "@/lib/auth/session";
import { readDb } from "@/lib/db";
import { exportVehicleDocuments } from "@/lib/transport/vehicle-document-export";
import { vehicleDocumentError } from "@/lib/transport/vehicle-document-store";
import { filterKeys, filterVehicleDocumentRows, getVehicleDocumentRows, VEHICLE_DOCUMENT_ROLES } from "@/lib/transport/vehicle-documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  const query = req.nextUrl.searchParams;
  const format = query.get("format") ?? "xlsx";
  if (!["xlsx", "csv", "pdf"].includes(format)) return jsonErr(req, "Select XLSX, CSV or PDF.");
  try {
    const filters = Object.fromEntries(filterKeys.map(key => [key, query.get(key) || ""]));
    const rows = getVehicleDocumentRows((await readDb()), auth.user.schoolId);
    const selected = query.get("scope") === "all" ? rows : filterVehicleDocumentRows(rows, filters);
    const { file, contentType } = exportVehicleDocuments(selected, format);
    return new NextResponse(new Uint8Array(file), { headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="vehicle-documents.${format}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return vehicleDocumentError(req, error); }
}
