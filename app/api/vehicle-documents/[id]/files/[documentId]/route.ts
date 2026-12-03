import { NextResponse, type NextRequest } from "next/server";
import { jsonOk, requireRole } from "@/lib/auth/session";
import { getVehicleDocumentFile, reviewVehicleDocument, vehicleDocumentError } from "@/lib/transport/vehicle-document-store";
import { VEHICLE_DOCUMENT_ROLES } from "@/lib/transport/vehicle-documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string; documentId: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const auth = await requireRole(req, VEHICLE_DOCUMENT_ROLES);
  if (auth.error) return auth.error;
  try {
    const { id, documentId } = await params;
    const { document, bytes } = await getVehicleDocumentFile(auth.user, id, documentId);
    const disposition = req.nextUrl.searchParams.has("download") ? "attachment" : "inline";
    const filename = encodeURIComponent(Buffer.from(document.name).toString("utf8")).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16)}`);
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": document.mimeType,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self' blob: data:",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) { return vehicleDocumentError(req, error); }
}

export async function PATCH(req: NextRequest, { params }: Context) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  try {
    const { id, documentId } = await params;
    const body = await req.json().catch(() => null);
    return jsonOk(req, { document: (await reviewVehicleDocument(auth.user, id, documentId, body?.decision, body?.comment)) });
  } catch (error) { return vehicleDocumentError(req, error); }
}
