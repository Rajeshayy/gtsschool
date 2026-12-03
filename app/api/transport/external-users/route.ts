import { uploadPortalFile, downloadPortalFile, removePortalFile } from "@/lib/supabase/portal-storage";


import { EXTERNAL_DOCUMENT_FIELD_PREFIX, EXTERNAL_DOCUMENT_TYPES, EXTERNAL_DOCUMENT_LIMIT, EXTERNAL_ID_TYPES, type ExternalTransportProfile, type ExternalDocument } from "@/lib/external-transport";

import { detectDriverDocumentType } from "@/lib/driver-documents";

import crypto from "node:crypto";
import path from "node:path";

import type { NextRequest } from "next/server";

import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";

import { mutateDb, readDb, todayIST, type UserRecord } from "@/lib/db";

import { hashPassword } from "@/lib/auth/password";



export const runtime = "nodejs";

const storage = "external-transport-documents";

const managers = ["admin", "transport_admin"] as const;

function accountSummary(user: UserRecord) {
  return {
    id: user.id, fullName: user.fullName, email: user.email, active: user.active,
    phone: user.phone || "", profile: user.externalProfile || null,
  };
}

export async function GET(req: NextRequest) {

  const auth = await requireRole(req, [...managers]);

  if (auth.error) return auth.error;

  const users = (await readDb()).users

    .filter(u => u.role === "transport_supervisor" && u.schoolId === auth.user.schoolId)

    .map(accountSummary);

  const response = jsonOk(req, { users });

  response.headers.set("Cache-Control", "private, no-store");

  return response;

}



export async function POST(req: NextRequest) {

  const auth = await requireRole(req, [...managers]);

  if (auth.error) return auth.error;

  const multipart = req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data");

  if (Number(req.headers.get("content-length") || 0) > 22 * 1024 * 1024) return jsonErr(req, "Upload is too large.", 413);

  const form = multipart ? await req.formData().catch(() => null) : null;

  if (multipart && !form) return jsonErr(req, "Unable to read the form. Please reselect the documents and submit again.");
  const body = form ? Object.fromEntries(
    [...form.entries()].filter(([, value]) => typeof value === "string")
  ) : await req.json().catch(() => null);

  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonErr(req, "Invalid request.");

  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

  const password = typeof body.password === "string" ? body.password : "";

  if (!fullName || fullName.length > 120) return jsonErr(req, "Enter a full name of up to 120 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return jsonErr(req, "Enter a valid login email.");
  if (password.length < 12 || password.length > 128) return jsonErr(req, "Use a password between 12 and 128 characters.");

  const text = (key: string, limit = 200) => typeof body[key] === "string" ? body[key].trim().slice(0, limit) : "";

  const phone = text("phone", 30);

  const profile: ExternalTransportProfile = {

    qualification: text("qualification"), address: text("address", 1000), dateOfBirth: text("dateOfBirth", 11), gender: text("gender", 30),

    company: text("company"), designation: text("designation"), experience: text("experience", 50),

    emergencyName: text("emergencyName"), emergencyPhone: text("emergencyPhone", 30), idType: text("idType", 50), idNumber: text("idNumber", 100), documents: [],

  };

  const validPhone = (value: string) => /^[+\d\s()-]+$/.test(value) && value.replace(/\D/g, "").length >= 10 && value.replace(/\D/g, "").length <= 15;

  if ((form || phone) && !validPhone(phone)) return jsonErr(req, "Enter a mobile number with 10 to 15 digits.");
  if (profile.emergencyPhone && !validPhone(profile.emergencyPhone)) return jsonErr(req, "Enter an emergency contact mobile number with 10 to 15 digits.");

  if (profile.idType && !(EXTERNAL_ID_TYPES as readonly string[]).includes(profile.idType)) return jsonErr(req, "Select a valid ID proof type.");

  if (profile.dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(profile.dateOfBirth) || Number.isNaN(Date.parse(profile.dateOfBirth)) || new Date(profile.dateOfBirth).toISOString().slice(0, 10) !== profile.dateOfBirth || profile.dateOfBirth > todayIST())) return jsonErr(req, "Enter a valid date of birth that is not in the future.");

  if (form && !profile.qualification) return jsonErr(req, "Enter the qualification.");
  if (form && !profile.address) return jsonErr(req, "Enter the residential address.");
  if (form && !profile.idType) return jsonErr(req, "Select an ID proof type.");
  if (form && !profile.idNumber) return jsonErr(req, "Enter the ID proof number.");

  const pending: { document: ExternalDocument; bytes: Buffer }[] = [];

  if (form) {

    for (const [key, file] of form.entries()) {

      const kind = key.startsWith(EXTERNAL_DOCUMENT_FIELD_PREFIX)
        ? key.slice(EXTERNAL_DOCUMENT_FIELD_PREFIX.length)
        : key;
      if (typeof file === "string") {
        if (file && key.startsWith(EXTERNAL_DOCUMENT_FIELD_PREFIX)) return jsonErr(req, "Select a file for each uploaded document.");
        continue;
      }

      if (!Object.hasOwn(EXTERNAL_DOCUMENT_TYPES, kind)) return jsonErr(req, "Invalid document field.");
      if (!file.name && !file.size) continue;
      if (pending.some(p => p.document.kind === kind)) return jsonErr(req, "Upload one file per document type.");

      const label = EXTERNAL_DOCUMENT_TYPES[kind as ExternalDocument["kind"]];
      if (!file.size || file.size > EXTERNAL_DOCUMENT_LIMIT) return jsonErr(req, `${label} must be between 1 byte and 5 MB.`);

      const bytes = Buffer.from(await file.arrayBuffer());

      const mimeType = detectDriverDocumentType(bytes);

      if (!mimeType) return jsonErr(req, `${label} must be a PDF, JPG, or PNG file.`);

      pending.push({ bytes, document: { id: crypto.randomUUID(), kind: kind as ExternalDocument["kind"], name: path.basename(file.name).replace(/[\r\n]/g, "").slice(0, 200), mimeType, size: file.size, uploadedAt: new Date().toISOString() } });

    }

    if (!pending.some(p => p.document.kind === "identity")) return jsonErr(req, "ID proof upload is required.");

  }

  profile.documents = pending.map(p => p.document);

  const passwordHash = hashPassword(password);

  const written: string[] = [];

  try {


    for (const item of pending) {

      const target = `${storage}/${item.document.id}`;

      await uploadPortalFile(target, item.bytes);

      written.push(target);

    }

    const result = (await mutateDb(db => {
      if (db.users.some(u => u.email.toLowerCase() === email)) return null;
      const now = new Date().toISOString();
      // Role, school and permissions cannot be supplied by the client.
      const user = { id: crypto.randomUUID(), fullName, email, passwordHash,
        role: "transport_supervisor" as const, schoolId: auth.user.schoolId,
        phone: phone || null, externalProfile: profile, vehicleId: null, active: true, createdAt: now, updatedAt: now };
      db.users.push(user);
      return accountSummary(user);
    }));
    if (!result) {
      await Promise.all(written.map(file => removePortalFile(file).catch(() => {})));
      return jsonErr(req, "An account with this email already exists.", 409);
    }
    return jsonOk(req, { user: result, message: "Transport Supervisor login created." }, 201);
  } catch {

    await Promise.all(written.map(file => removePortalFile(file).catch(() => {})));

    return jsonErr(req, "Unable to save the account and documents. Please try again.", 500);

  }

}



export async function PATCH(req: NextRequest) {

  const auth = await requireRole(req, [...managers]);

  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);

  if (!body || typeof body.id !== "string" || typeof body.active !== "boolean") return jsonErr(req, "Invalid request.");

  const changed = (await mutateDb(db => {

    const user = db.users.find(u => u.id === body.id && u.role === "transport_supervisor" && u.schoolId === auth.user.schoolId);

    if (!user) return false;

    user.active = body.active;

    user.updatedAt = new Date().toISOString();

    return true;

  }));

  if (!changed) return jsonErr(req, "Transport Supervisor account not found.", 404);

  return jsonOk(req, { message: body.active ? "Access enabled." : "Access revoked." });

}

