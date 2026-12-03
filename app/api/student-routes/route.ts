import { FIXED_ROUTES_MESSAGE } from "@/lib/db/student-routes";
import type { NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { readDb } from "@/lib/db";

const roles = ["admin", "transport_admin"] as const;

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...roles]);
  if (auth.error) return auth.error;
  return jsonOk(req, { routes: (await readDb()).routes.filter(r => r.schoolId === auth.user.schoolId && r.active !== false) });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, [...roles]);
  if (auth.error) return auth.error;
  return jsonErr(req, FIXED_ROUTES_MESSAGE, 409);
}
