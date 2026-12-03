import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function normPhone(p?: string | null): string {
  return (p || "").replace(/\D/g, "").slice(-10);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["parent", "admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const studentId = String(body.studentId || "");
  const fromDate = String(body.fromDate || todayIST());
  const toDate = String(body.toDate || fromDate);
  const trips = body.trips === "AM" || body.trips === "PM" ? body.trips : "both";
  const kind = body.kind === "parent_pickup" || body.kind === "parent_drop" ? body.kind : "absent";
  const reason = String(body.reason || "").trim();

  if (!studentId) return jsonErr(req, "studentId is required");
  if (toDate < fromDate) return jsonErr(req, "End date cannot be before start date");

  const res = (await mutateDb((db) => {
    const st = db.students.find((s) => s.id === studentId && s.active);
    if (!st) return { error: "Student not found", status: 404 };

    // Parent privacy check: parent can only mark their own child absent
    if (auth.user.role === "parent") {
      const up = normPhone(auth.user.phone);
      const isOwn = st.parentUserId === auth.user.id || (up.length === 10 && normPhone(st.parentPhone) === up);
      if (!isOwn) {
        return { error: "Forbidden: you can only manage absence requests for your own child.", status: 403 };
      }
    }

    const leave = {
      id: `lv-${crypto.randomUUID().slice(0, 8)}`,
      studentId,
      fromDate,
      toDate,
      trips: trips as "AM" | "PM" | "both",
      kind: kind as "absent" | "parent_pickup" | "parent_drop",
      reason,
      createdBy: auth.user.fullName,
      createdAt: new Date().toISOString(),
    };
    db.leaves.unshift(leave);
    return { leave };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { leave: res.leave, message: "Saved · driver will see this on the trip manifest" }, 201);
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, ["parent", "admin", "ops"]);
  if (auth.error) return auth.error;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return jsonErr(req, "id is required");

  const res = (await mutateDb((db) => {
    const lv = db.leaves.find((l) => l.id === id && !l.cancelled);
    if (!lv) return { error: "Absence record not found", status: 404 };

    if (auth.user.role === "parent") {
      const st = db.students.find((s) => s.id === lv.studentId);
      const up = normPhone(auth.user.phone);
      const isOwn = st && (st.parentUserId === auth.user.id || (up.length === 10 && normPhone(st.parentPhone) === up));
      if (!isOwn) return { error: "Forbidden: you can only cancel your own requests.", status: 403 };
    }

    lv.cancelled = true;
    return { ok: true };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { message: "Absence request cancelled" });
}
