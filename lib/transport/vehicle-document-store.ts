import { randomUUID } from "node:crypto";
import { uploadPortalFile, downloadPortalFile, removePortalFile } from "@/lib/supabase/portal-storage";
import path from "node:path";
import type { NextRequest } from "next/server";
import { jsonErr } from "../auth/session";
import { mutateDb, readDb, todayIST, type DbSchema, type UserRecord, type VehicleRecord } from "../db";
import { detectDriverDocumentType, DRIVER_DOCUMENT_LIMIT } from "../driver-documents";
import {
  getVehicleDocumentRows, isDate, isDocumentKind, linkedExpiryField, profileDateFields, profileFields,
  vehicleExpiryFields, VEHICLE_OWNERSHIPS, VEHICLE_TYPES,
  type Decision, type ProfileField, type VehicleDocument, type VehicleDocumentEvent, type VehicleDocumentProfile, type VehicleExpiryField,
} from "./vehicle-documents";

const storage = "vehicle-documents";

export class VehicleDocumentError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function vehicleDocumentError(req: NextRequest, error: unknown) {
  if (error instanceof VehicleDocumentError) return jsonErr(req, error.message, error.status);
  console.error("Vehicle documents request failed", error);
  return jsonErr(req, "Unable to complete the vehicle document request.", 500);
}

function scopedVehicle(db: DbSchema, user: Omit<UserRecord, "passwordHash">, id: string) {
  const vehicle = db.vehicles.find(record => record.id === id && record.schoolId === user.schoolId);
  if (!vehicle) throw new VehicleDocumentError("Vehicle not found.", 404);
  return vehicle;
}

export function vehicleDocumentDetail(db: DbSchema, user: Omit<UserRecord, "passwordHash">, id: string) {
  scopedVehicle(db, user, id);
  return {
    vehicle: getVehicleDocumentRows(db, user.schoolId).find(vehicle => vehicle.id === id)!,
    history: (db.vehicleDocumentEvents ?? []).filter(event => event.vehicleId === id).reverse(),
  };
}

function recordEvent(db: DbSchema, user: Omit<UserRecord, "passwordHash">, vehicleId: string, at: string,
  event: Pick<VehicleDocumentEvent, "action" | "description" | "documentId">) {
  (db.vehicleDocumentEvents ??= []).push({ id: randomUUID(), vehicleId, actor: user.fullName, at, ...event });
  const profile = ((db.vehicleDocumentProfiles ??= {})[vehicleId] ??= {});
  profile.updatedBy = user.fullName;
  profile.updatedAt = at;
}

function readField(body: Record<string, unknown>, name: string, max: number) {
  const value = body[name] ?? "";
  if (typeof value !== "string" || value.trim().length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    throw new VehicleDocumentError(`Invalid value for ${name}.`);
  }
  return value.trim();
}

export async function saveVehicleDocumentProfile(user: Omit<UserRecord, "passwordHash">, input: unknown, id?: string) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new VehicleDocumentError("Invalid vehicle details.");
  const body = input as Record<string, unknown>;
  const regNo = readField(body, "regNo", 40).toUpperCase();
  const type = VEHICLE_TYPES.find(value => value === body.type);
  const ownership = VEHICLE_OWNERSHIPS.find(value => value === body.ownership);
  if (!/^[A-Z0-9][A-Z0-9 -]*$/.test(regNo) || !type || !ownership) {
    throw new VehicleDocumentError("Enter a valid registration number, vehicle type and ownership.");
  }
  const driverId = readField(body, "driverId", 100) || null;
  const profile: VehicleDocumentProfile = {};
  for (const key of Object.keys(profileFields) as ProfileField[]) {
    const value = readField(body, key, key === "comments" || key === "challan" ? 2000 : 120);
    if (value && profileDateFields.some(dateKey => dateKey === key) && (!isDate(value) || value > todayIST())) {
      throw new VehicleDocumentError(`${profileFields[key]} must be a valid date on or before today.`);
    }
    profile[key] = value;
  }
  if (profile.manufacturingDate && profile.registrationDate && profile.manufacturingDate > profile.registrationDate) {
    throw new VehicleDocumentError("Registration date must be on or after the manufacturing date.");
  }
  const expiry = Object.fromEntries((Object.keys(vehicleExpiryFields) as VehicleExpiryField[]).map(key => {
    const value = readField(body, key, 10);
    if (value && !isDate(value)) throw new VehicleDocumentError(`Enter a valid ${vehicleExpiryFields[key].toLowerCase()}.`);
    return [key, value];
  })) as Record<VehicleExpiryField, string>;

  return (await mutateDb(db => {
    const previous = id ? scopedVehicle(db, user, id) : undefined;
    const normalizedReg = (value: string) => value.toUpperCase().replace(/[\s-]+/g, "");
    if (db.vehicles.some(vehicle => vehicle.schoolId === user.schoolId && vehicle.id !== id && normalizedReg(vehicle.regNo) === normalizedReg(regNo))) {
      throw new VehicleDocumentError("This registration number already belongs to a vehicle.", 409);
    }
    if (driverId && !db.drivers.some(driver => driver.id === driverId && driver.schoolId === user.schoolId)) {
      throw new VehicleDocumentError("Selected driver not found.", 404);
    }
    const vehicle: VehicleRecord = previous ?? {
      id: randomUUID(), schoolId: user.schoolId, regNo, type, ownership, driverId, seatsPermitted: 0,
      attendant: "", attendantPhone: "", gpsDeviceId: "", rfidReaderId: "", odo: 0, serviceKm: 0,
      lastServiceKm: 0, lastServiceDate: "", fcExpiry: "", permitExpiry: "", insuranceExpiry: "",
      pucExpiry: "", taxExpiry: "", extinguisherExpiry: "", firstAidExpiry: "", speedGovDue: "",
      gpsCertExpiry: "", cctvWorking: false, gpsOk: false, inWorkshop: false,
    };
    for (const document of db.vehicleDocuments ?? []) {
      if (document.vehicleId !== vehicle.id || document.replacedAt) continue;
      const field = linkedExpiryField(document.kind);
      if (field) expiry[field] = document.expiryDate;
    }
    const profiles = db.vehicleDocumentProfiles ??= {};
    const previousProfile = profiles[vehicle.id] ?? {};
    const fleetUpdates = { regNo, type, ownership, driverId, ...expiry };
    const fleetLabels = {
      regNo: "Registration Number", type: "Vehicle Type", ownership: "Vehicle Ownership", driverId: "Driver Name",
      ...vehicleExpiryFields,
    };
    const changed = [
      ...(Object.keys(fleetUpdates) as (keyof typeof fleetUpdates)[]).flatMap(key =>
        (vehicle[key] ?? "") === (fleetUpdates[key] ?? "") ? [] : [fleetLabels[key]]),
      ...(Object.keys(profileFields) as ProfileField[]).flatMap(key =>
        (previousProfile[key] ?? "") === profile[key] ? [] : [profileFields[key]]),
    ];
    if (previous && !changed.length) return vehicleDocumentDetail(db, user, vehicle.id);
    Object.assign(vehicle, fleetUpdates);
    if (!previous) db.vehicles.push(vehicle);
    const at = new Date().toISOString();
    profiles[vehicle.id] = {
      ...previousProfile, ...profile,
      ...(!previous ? { createdBy: user.fullName, createdAt: at } : {}),
    };
    recordEvent(db, user, vehicle.id, at, {
      action: previous ? "Updated" : "Created",
      description: previous ? changed.join(", ") : regNo,
    });
    return vehicleDocumentDetail(db, user, vehicle.id);
  }));
}

const requestLimit = DRIVER_DOCUMENT_LIMIT + 64 * 1024;

async function boundedForm(req: NextRequest): Promise<FormData> {
  if (!req.body || !req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    throw new VehicleDocumentError("Submit a multipart document upload.");
  }
  if (Number(req.headers.get("content-length") || 0) > requestLimit) throw new VehicleDocumentError("Document exceeds 5 MB.", 413);
  let size = 0;
  const body = req.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > requestLimit) throw new VehicleDocumentError("Document exceeds 5 MB.", 413);
      controller.enqueue(chunk);
    },
  }));
  try {
    return await new Response(body, { headers: { "Content-Type": req.headers.get("content-type")! } }).formData();
  } catch (error) {
    if (size > requestLimit) throw new VehicleDocumentError("Document exceeds 5 MB.", 413);
    throw new VehicleDocumentError(error instanceof VehicleDocumentError ? error.message : "Invalid document upload.");
  }
}

export async function uploadVehicleDocument(req: NextRequest, user: Omit<UserRecord, "passwordHash">, vehicleId: string) {
  scopedVehicle((await readDb()), user, vehicleId);
  const form = await boundedForm(req);
  const kind = String(form.get("kind") ?? "");
  const expiryDate = String(form.get("expiryDate") ?? "");
  const replaceId = String(form.get("replaceId") ?? "");
  const file = form.get("file");
  if (!isDocumentKind(kind) || !isDate(expiryDate) || !(file instanceof File) || !file.size) {
    throw new VehicleDocumentError("Select a document type, a valid expiry date and a file.");
  }
  if (file.size > DRIVER_DOCUMENT_LIMIT) throw new VehicleDocumentError("Document exceeds 5 MB.", 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = detectDriverDocumentType(bytes);
  const name = file.name.split(/[\\/]/).at(-1)?.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200) || "";
  const extension = { "application/pdf": /\.pdf$/i, "image/jpeg": /\.jpe?g$/i, "image/png": /\.png$/i };
  if (!mimeType || !extension[mimeType as keyof typeof extension]?.test(name)) {
    throw new VehicleDocumentError("Upload a valid PDF, JPG, JPEG or PNG file.");
  }
  const document: VehicleDocument = {
    id: randomUUID(), vehicleId, kind, name, mimeType, size: file.size, expiryDate,
    uploadedAt: new Date().toISOString(), uploadedBy: user.fullName,
  };

  const filePath = `${storage}/${document.id}`;
  await uploadPortalFile(filePath, bytes);
  try {
    return (await mutateDb(db => {
      const vehicle = scopedVehicle(db, user, vehicleId);
      const documents = db.vehicleDocuments ??= [];
      const current = documents.filter(record => record.vehicleId === vehicleId && record.kind === kind && !record.replacedAt);
      const replaced = current.find(record => record.id === replaceId);
      if ((replaceId && !replaced) || (!replaceId && current.length && kind !== "other")) {
        throw new VehicleDocumentError("The current document changed. Refresh the vehicle and try again.", 409);
      }
      if (replaced) {
        replaced.replacedAt = document.uploadedAt;
        document.seriesId = replaced.seriesId ?? replaced.id;
      }
      const field = linkedExpiryField(kind);
      if (field) vehicle[field] = expiryDate;
      documents.push(document);
      recordEvent(db, user, vehicleId, document.uploadedAt, {
        action: replaced ? "Replaced" : "Uploaded", documentId: document.id,
        description: replaced ? `${replaced.name} → ${name} (expires ${expiryDate})` : `${name} (expires ${expiryDate})`,
      });
      return document;
    }));
  } catch (error) {
    await removePortalFile(filePath).catch(() => {});
    throw error;
  }
}

export async function getVehicleDocumentFile(user: Omit<UserRecord, "passwordHash">, vehicleId: string, documentId: string) {
  const db = (await readDb());
  scopedVehicle(db, user, vehicleId);
  const document = db.vehicleDocuments?.find(record => record.id === documentId && record.vehicleId === vehicleId);
  if (!document || !/^[a-f0-9-]{36}$/.test(document.id)) throw new VehicleDocumentError("Document not found.", 404);
  const bytes = await downloadPortalFile(`${storage}/${document.id}`).catch(() => null);
  if (!bytes) throw new VehicleDocumentError("Document file unavailable.", 404);
  return { document, bytes };
}

export async function reviewVehicleDocument(user: Omit<UserRecord, "passwordHash">, vehicleId: string, documentId: string, decision: unknown, reason: unknown) {
  if (user.role !== "admin") throw new VehicleDocumentError("Only Super Admin can review documents.", 403);
  if (decision !== "Approved" && decision !== "Rejected") throw new VehicleDocumentError("Select Approve or Reject.");
  const comment = readField({ reason }, "reason", 2000);
  if (decision === "Rejected" && !comment) throw new VehicleDocumentError("Enter a rejection comment.");
  return (await mutateDb(db => {
    scopedVehicle(db, user, vehicleId);
    const document = db.vehicleDocuments?.find(record => record.id === documentId && record.vehicleId === vehicleId && !record.replacedAt);
    if (!document) throw new VehicleDocumentError("Current document not found.", 404);
    if (document.decision) throw new VehicleDocumentError("This document has already been reviewed. Upload a replacement to submit it again.", 409);
    const at = new Date().toISOString();
    document.decision = { status: decision as Decision, at, by: user.fullName, comment };
    recordEvent(db, user, vehicleId, at, { action: decision, documentId, description: comment ? `${document.name} — ${comment}` : document.name });
    return document;
  }));
}
