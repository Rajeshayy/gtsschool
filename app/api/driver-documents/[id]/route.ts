import crypto from "node:crypto";
import { uploadPortalFile, downloadPortalFile, removePortalFile } from "@/lib/supabase/portal-storage";
import { NextResponse, type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { readDb, mutateDb } from "@/lib/db";
import { DRIVER_DOCUMENT_LIMIT, DRIVER_DOCUMENT_TYPES, detectDriverDocumentType, type DriverDocument, type DriverDocumentKind } from "@/lib/driver-documents";

export const runtime = "nodejs";
const storage = "driver-documents";
const roles = ["admin", "transport_admin"] as const;

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, [...roles]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  if (!(await readDb()).drivers.some(driver => driver.id === id)) return jsonErr(req, "Driver not found", 404);
  const requestLimit = (Object.keys(DRIVER_DOCUMENT_TYPES).length + 1) * DRIVER_DOCUMENT_LIMIT;
  if (Number(req.headers.get("content-length") || 0) > requestLimit) return jsonErr(req, "Upload is too large.", 413);
  const form = await req.formData().catch(() => null);
  if (!form) return jsonErr(req, "Invalid upload.");
  const pending: { document: DriverDocument; bytes: Buffer }[] = [];
  for (const [kind, file] of form.entries()) {
    if (!Object.hasOwn(DRIVER_DOCUMENT_TYPES, kind) || !(file instanceof File)) return jsonErr(req, "Invalid document field.");
    if (!file.size || file.size > DRIVER_DOCUMENT_LIMIT) return jsonErr(req, "Each document must be between 1 byte and 5 MB.");
    if (pending.some(item => item.document.kind === kind)) return jsonErr(req, "Upload one file per document type.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = detectDriverDocumentType(bytes);
    if (!mimeType) return jsonErr(req, "Only PDF, JPG, and PNG documents are accepted.");
    if (kind === "profile" && mimeType === "application/pdf") return jsonErr(req, "Profile images must be JPG or PNG.");
    pending.push({ document: { id: crypto.randomUUID(), kind: kind as DriverDocumentKind, name: file.name.replace(/[\r\n]/g, "").slice(0, 200), mimeType, size: file.size, uploadedAt: new Date().toISOString() }, bytes });
  }
  if (!pending.length) return jsonErr(req, "Select at least one document.");
  const written: string[] = [];
  try {
    for (const item of pending) {
      const target = `${storage}/${item.document.id}`;
      await uploadPortalFile(target, item.bytes);
      written.push(target);
    }
    const result = (await mutateDb(db => {
      const driver = db.drivers.find(driver => driver.id === id);
      if (!driver) return null;
      // Keep prior versions attached, so replacement never leaves untracked files.
      driver.documents = [...(driver.documents || []), ...pending.map(item => item.document)];
      (db.driverProfiles ??= {})[id] = {
        ...db.driverProfiles?.[id],
        updatedAt: new Date().toISOString(),
        updatedBy: auth.user.fullName,
      };
      return driver.documents;
    }));
    if (!result) {
      await Promise.all(written.map(file => removePortalFile(file)));
      return jsonErr(req, "Driver not found", 404);
    }
    return jsonOk(req, { documents: result }, 201);
  } catch (error) {
    await Promise.all(written.map(file => removePortalFile(file).catch(() => {})));
    console.error("Driver document upload failed", error);
    return jsonErr(req, "Unable to save documents. Please try again.", 500);
  }
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, [...roles]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const documentId = req.nextUrl.searchParams.get("document");
  const driver = (await readDb()).drivers.find(driver => driver.id === id);
  if (!driver) return jsonErr(req, "Driver not found", 404);
  if (!documentId) return jsonOk(req, { documents: driver.documents || [] });
  const document = driver.documents?.find(item => item.id === documentId);
  if (!document || !/^[a-f0-9-]{36}$/.test(document.id)) return jsonErr(req, "Document not found", 404);
  try {
    const bytes = await downloadPortalFile(`${storage}/${document.id}`);
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": document.mimeType,
      "Content-Disposition": `${document.kind === "profile" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(document.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch { return jsonErr(req, "Document file unavailable", 404); }
}
