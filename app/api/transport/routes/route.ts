import { FIXED_ROUTES_MESSAGE } from "@/lib/db/student-routes";
import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { readDb } from "@/lib/db";
import { TRANSPORT_ALLOWED_ROLES, enrichRoute } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const status = req.nextUrl.searchParams.get("status") || "all";

  const routes = db.routes.filter(route => route.schoolId === auth.user.schoolId)
    .map((r) => enrichRoute(r, db))
    .filter((r) => {
      if (status === "active" && !r.active) return false;
      if (status === "inactive" && r.active) return false;
      if (
        q &&
        !`${r.name} ${r.routeCode} ${r.startLocation} ${r.endLocation} ${r.vehicleRegNo || ""} ${r.driverName || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

  return jsonOk(req, { routes });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  return jsonErr(req, FIXED_ROUTES_MESSAGE, 409);
}
