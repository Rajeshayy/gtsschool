import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runVehicleDocumentReminders } from "@/lib/transport/vehicle-document-reminders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const secret = process.env.VEHICLE_DOCUMENT_CRON_SECRET ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(req.headers.get("authorization") ?? "");
  if (secret.length < 32 || received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runVehicleDocumentReminders();
    return NextResponse.json(result, { status: !result.configured ? 503 : result.failed ? 502 : 200 });
  } catch {
    return NextResponse.json({ error: "Reminder job failed." }, { status: 500 });
  }
}
