import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { monthlyEmailConfigured, runMonthlyTransportReports } from "@/lib/transport/monthly-transport-report";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.MONTHLY_TRANSPORT_CRON_SECRET ?? "";
  const want = Buffer.from("Bearer " + secret);
  const provided = Buffer.from(req.headers.get("authorization") ?? "");
  if (secret.length < 32 || want.length !== provided.length || !timingSafeEqual(want, provided)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!monthlyEmailConfigured()) return NextResponse.json({ error: "Email provider is not configured." }, { status: 503 });
  try {
    const result = await runMonthlyTransportReports();
    return NextResponse.json(result, { status: result.failed ? 502 : 200 });
  } catch {
    return NextResponse.json({ error: "The monthly report job failed." }, { status: 500 });
  }
}
