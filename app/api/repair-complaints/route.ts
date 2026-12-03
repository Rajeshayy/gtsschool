import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { jsonErr, jsonOk, requireRole } from "@/lib/auth/session";
import { mutateDb, readDb } from "@/lib/db";
import { TRANSPORT_WORKSPACE_ROLES } from "@/lib/transport/workspace-access";
import {
  isRepairStatus,
  REPAIR_LIMITS,
  type RepairComplaint,
  type RepairComplaintRecord,
} from "@/lib/transport/repair-complaints";

function view({ schoolId, driverUserId, ...complaint }: RepairComplaintRecord): RepairComplaint {
  return complaint;
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["driver", ...TRANSPORT_WORKSPACE_ROLES]);
  if (auth.error) return auth.error;

  const { id, role, schoolId } = auth.user;
  const complaints = (await readDb()).repairComplaints
    .filter(item => item.schoolId === schoolId && (role !== "driver" || item.driverUserId === id))
    .map(view);
  const response = jsonOk(req, { complaints });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["driver"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const vehicle = typeof body?.vehicle === "string" ? body.vehicle.trim().toUpperCase() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  if (!vehicle || vehicle.length > REPAIR_LIMITS.vehicle || !description || description.length > REPAIR_LIMITS.description) {
    return jsonErr(req, "Enter a vehicle registration or fleet number and a description within the character limits.");
  }

  const complaint: RepairComplaintRecord = {
    id: randomUUID(),
    schoolId: auth.user.schoolId,
    driverUserId: auth.user.id,
    driverName: auth.user.fullName,
    vehicle,
    description,
    status: "Open",
    createdAt: new Date().toISOString(),
    updates: [],
  };
  (await mutateDb(db => db.repairComplaints.unshift(complaint)));
  return jsonOk(req, { complaint: view(complaint) }, 201);
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, TRANSPORT_WORKSPACE_ROLES);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => null);
  const { id, status, revision } = body ?? {};
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  if (typeof id !== "string" || !isRepairStatus(status) || !Number.isSafeInteger(revision) ||
      revision < 0 || note.length > REPAIR_LIMITS.note) {
    return jsonErr(req, "Choose a valid status and keep the update within the character limit.");
  }

  const result = (await mutateDb(db => {
    const complaint = db.repairComplaints.find(item => item.id === id && item.schoolId === auth.user.schoolId);
    if (!complaint) return { error: "Complaint not found.", status: 404 } as const;
    if (complaint.updates.length !== revision) {
      return { error: "This complaint was updated. Refresh before saving your changes.", status: 409 } as const;
    }
    if (complaint.status === status && !note) {
      return { error: "Change the status or enter an update note.", status: 400 } as const;
    }
    complaint.status = status;
    complaint.updates.push({ status, note, updatedAt: new Date().toISOString(), updatedBy: auth.user.fullName });
    return { complaint: view(complaint) };
  }));
  if (result.error) return jsonErr(req, result.error, result.status);
  return jsonOk(req, { complaint: result.complaint });
}
