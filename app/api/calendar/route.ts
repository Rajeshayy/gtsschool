import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, mutateDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const date = String(body.date || "").slice(0, 10);
  const type = (["Holiday", "Early dismissal", "Late start", "Exam", "Event"].includes(body.type)
    ? body.type
    : "Holiday") as "Holiday" | "Early dismissal" | "Late start" | "Exam" | "Event";
  const title = String(body.title || "").trim();
  const time = typeof body.time === "string" ? body.time.trim() : "";
  const noTransport = Boolean(body.noTransport);
  const notify = body.notify !== false;

  if (!date || !title) return jsonErr(req, "Date and title are required.");

  const res = (await mutateDb((db) => {
    const entry = {
      id: `cal-${crypto.randomUUID().slice(0, 8)}`,
      schoolId: PREMIA_SCHOOL_ID,
      date,
      type,
      title,
      time: time || undefined,
      noTransport,
      notify,
    };
    db.calendar.push(entry);

    if (notify) {
      const text = noTransport
        ? `No school bus on ${date} — ${title}. Regular service resumes the next working day.`
        : type === "Early dismissal"
        ? `${title} on ${date}: school closes early and afternoon buses depart at ${time || "revised time"}.`
        : type === "Late start"
        ? `${title} on ${date}: school starts late (${time || "revised time"}).`
        : `${type}: ${title} on ${date}.`;

      db.notices.unshift({
        id: `ntc-${crypto.randomUUID().slice(0, 8)}`,
        schoolId: PREMIA_SCHOOL_ID,
        date,
        at: new Date().toISOString(),
        audience: "all",
        text,
        by: "School calendar",
        channel: "Push + WhatsApp",
      });
    }

    return { entry };
  }));

  return jsonOk(req, res, 201);
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return jsonErr(req, "id is required");

  const ok = (await mutateDb((db) => {
    const idx = db.calendar.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    db.calendar.splice(idx, 1);
    return true;
  }));

  if (!ok) return jsonErr(req, "Calendar entry not found", 404);
  return jsonOk(req, { message: "Calendar entry removed" });
}
