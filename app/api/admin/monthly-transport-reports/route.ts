import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { jsonErr, jsonOk, requireRole } from "@/lib/auth/session";
import { mutateDb, readDb, todayIST } from "@/lib/db";
import { lastCompletedMonth, monthlyEmailConfigured, sendMonthlyTransportReport, validRecipient, validReportMonth } from "@/lib/transport/monthly-transport-report";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  const db = (await readDb());
  const schoolId = auth.user.schoolId;
  const history = (db.monthlyTransportMail ?? []).filter(item => item.schoolId === schoolId)
    .sort((a, b) => b.attemptedAt.localeCompare(a.attemptedAt))
    .map(({ id, month, recipient, trigger, actor, status, attempts, attemptedAt, providerId, error }) =>
      ({ id, month, recipient, trigger, actor, status, attempts, attemptedAt, providerId, error }));
  return jsonOk(req, {
    recipient: db.monthlyTransportRecipients?.[schoolId] ?? "", history, emailConfigured: monthlyEmailConfigured(),
    defaultMonth: lastCompletedMonth(), currentMonth: todayIST().slice(0, 7),
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  const body = await req.json().catch(() => null);
  const email = typeof body?.recipient === "string" ? body.recipient.trim() : "";
  if (!validRecipient(email)) return jsonErr(req, "Enter a valid recipient email address.");
  (await mutateDb(db => { (db.monthlyTransportRecipients ??= {})[auth.user.schoolId] = email; }));
  return jsonOk(req, { recipient: email });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  const body = await req.json().catch(() => null);
  const month = body?.month || lastCompletedMonth();
  if (!validReportMonth(month)) return jsonErr(req, "Select a valid report month.");
  const schoolId = auth.user.schoolId;
  if (!(await readDb()).monthlyTransportRecipients?.[schoolId]) return jsonErr(req, "Save a report recipient first.");
  const requestId = typeof body?.requestId === "string" && /^[\da-f]{32}$/i.test(body.requestId) ? body.requestId : randomUUID();
  try {
    const job = await sendMonthlyTransportReport(schoolId, month, "Manual", auth.user.fullName, requestId);
    return job.status === "Accepted" ? jsonOk(req, { status: job.status, providerId: job.providerId }) :
      jsonErr(req, job.error || "The report could not be sent.", 502);
  } catch (error) {
    console.error("Manual monthly transport report failed", error);
    return jsonErr(req, "The report could not be sent.", 500);
  }
}
