import { randomUUID } from "node:crypto";
import { uploadPortalFile, downloadPortalFile, removePortalFile } from "@/lib/supabase/portal-storage";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { jsonErr, jsonOk, requireRole } from "@/lib/auth/session";
import { mutateDb, readDb } from "@/lib/db";
import { detectDriverDocumentType, DRIVER_DOCUMENT_LIMIT } from "@/lib/driver-documents";
import { TRANSPORT_WORKSPACE_ROLES } from "@/lib/transport/workspace-access";
import {
  MAX_REPAIR_BILLS, VEHICLE_REPAIR_NAME_LIMIT, VEHICLE_REPAIR_NOTES_LIMIT, VEHICLE_REPAIR_PARTS,
  type NewVehicleRepair,
} from "@/lib/transport/vehicle-repairs";

const billDirectory = "vehicle-repair-bills";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, TRANSPORT_WORKSPACE_ROLES);
  if (auth.error) return auth.error;

  const repairs = (await readDb()).vehicleRepairs
    .filter(repair => repair.schoolId === auth.user.schoolId)
    .map(({ schoolId, ...repair }) => repair);
  const billId = req.nextUrl.searchParams.get("bill");
  if (billId === null) {
    const response = jsonOk(req, { repairs });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  const bill = /^[a-f0-9-]{36}$/.test(billId) && repairs.flatMap(repair => repair.bills).find(item => item.id === billId);
  if (!bill) return jsonErr(req, "Bill not found.", 404);
  try {
    const bytes = await downloadPortalFile(`${billDirectory}/${bill.id}`);
    const filename = encodeURIComponent(bill.name).replaceAll("'", "%27");
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": bill.mimeType,
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return jsonErr(req, "Bill file unavailable.", 404);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, TRANSPORT_WORKSPACE_ROLES);
  if (auth.error) return auth.error;

  const maxRequestBytes = MAX_REPAIR_BILLS * DRIVER_DOCUMENT_LIMIT + 64 * 1024;
  if (Number(req.headers.get("content-length")) > maxRequestBytes) {
    return jsonErr(req, "Upload up to three bills of 5 MB each.", 413);
  }
  const form = await req.formData().catch(() => null);
  if (!form) return jsonErr(req, "Provide a valid repair form.");
  function field(name: string) {
    const value = form?.get(name);
    return typeof value === "string" ? value.trim() : "";
  }
  const busName = field("busName");
  const busNumber = field("busNumber");
  const driverName = field("driverName");
  const notes = field("notes");
  const selected = new Set(form.getAll("parts"));
  const parts = VEHICLE_REPAIR_PARTS.filter(part => selected.has(part));
  const batteryNumber = parts.includes("Battery") ? field("batteryNumber") : "";
  const names = [busName, busNumber, driverName];
  if (names.some(name => !name || name.length > VEHICLE_REPAIR_NAME_LIMIT) ||
      !parts.length || parts.length !== selected.size) {
    return jsonErr(req, "Enter a bus name, bus number, driver name, and at least one valid damaged part.");
  }
  if (notes.length > VEHICLE_REPAIR_NOTES_LIMIT || batteryNumber.length > VEHICLE_REPAIR_NAME_LIMIT) {
    return jsonErr(req, "Keep notes within 2,000 characters and the battery number within 120 characters.");
  }

  const uploads = form.getAll("bills").filter(file => typeof file === "string" || file.name || file.size);
  if (uploads.length > MAX_REPAIR_BILLS) return jsonErr(req, "Upload up to three bills per repair.");
  const bills: NewVehicleRepair["bills"] = [];
  const contents: Uint8Array[] = [];
  for (const file of uploads) {
    if (typeof file === "string" || !file.size || file.size > DRIVER_DOCUMENT_LIMIT) {
      return jsonErr(req, "Each bill must be a PDF, JPEG, or PNG up to 5 MB.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mimeType = detectDriverDocumentType(bytes);
    if (!mimeType) return jsonErr(req, "Each bill must be a PDF, JPEG, or PNG.");
    const name = file.name.split(/[\\/]/).pop()?.trim() || "Bill";
    // A UTF-8 round trip replaces lone surrogates when a long filename is truncated.
    bills.push({ id: randomUUID(), name: Buffer.from(name.slice(0, 160)).toString(), mimeType });
    contents.push(bytes);
  }

  const repair: NewVehicleRepair = {
    id: randomUUID(), busName, busNumber, driverName, parts, bills, notes,
    ...(batteryNumber ? { batteryNumber } : {}),
    createdAt: new Date().toISOString(), createdBy: auth.user.fullName,
  };
  const written: string[] = [];
  try {
    for (const [index, bill] of bills.entries()) {
      const destination = `${billDirectory}/${bill.id}`;
      await uploadPortalFile(destination, contents[index]);
      written.push(destination);
    }
    (await mutateDb(db => db.vehicleRepairs.unshift({ ...repair, schoolId: auth.user.schoolId })));
  } catch {
    await Promise.allSettled(written.map(file => removePortalFile(file)));
    return jsonErr(req, "Unable to save the vehicle repair.", 500);
  }
  return jsonOk(req, { repair }, 201);
}
