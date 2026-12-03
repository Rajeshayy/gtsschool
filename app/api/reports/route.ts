import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const date = String(body.date || todayIST());
  const rows = Array.isArray(body.rows) ? body.rows : null;
  const operatorRows = Array.isArray(body.operatorRows) ? body.operatorRows : [];

  if (!rows) return jsonErr(req, "rows array is required");

  const report = (await mutateDb((db) => {
    const id = `${date}_${PREMIA_SCHOOL_ID}`;
    const doc = {
      id,
      date,
      schoolId: PREMIA_SCHOOL_ID,
      rows,
      operatorRows,
      savedAt: new Date().toISOString(),
      by: auth.user.fullName,
    };
    const idx = db.reports.findIndex((r) => r.id === id);
    if (idx !== -1) db.reports[idx] = doc;
    else db.reports.unshift(doc);
    return doc;
  }));

  return jsonOk(req, { report, message: "Daily arrival report saved" });
}
