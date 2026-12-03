import { NextResponse, type NextRequest } from "next/server";
import type { Role, UserRecord } from "../db/types";
import { findSessionAccount } from "./accounts";

type SessionAccount = Omit<UserRecord, "passwordHash">;
import { SESSION_COOKIE_NAME, verifySessionToken } from "./token";
import { withCors } from "./cors";
import { isRepairManagementRequest } from "../transport/repair-complaints";
import { isVehicleRepairRequest } from "../transport/vehicle-repairs";
import { FLEET_TRACKING_API } from "../transport/live-tracking";

export async function getSessionUserFromRequest(req: NextRequest): Promise<SessionAccount | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;
  const user = await findSessionAccount(payload.sub, payload.schoolId);
  if (!user || !user.active) return null;
  if (user.role === "transport_supervisor") {
    const pathname = req.nextUrl.pathname;
    const canReadStudents = pathname === "/api/external-transport/students" && req.method === "GET";
    const canReadTracking = pathname === FLEET_TRACKING_API && req.method === "GET";
    if (!canReadStudents && !canReadTracking && !isRepairManagementRequest(pathname, req.method) &&
        !isVehicleRepairRequest(pathname, req.method)) return null;
  }
  return user;
}

export async function requireRole(
  req: NextRequest,
  allowedRoles: readonly Role[]
): Promise<{ user: SessionAccount; error?: never } | { user?: never; error: NextResponse }> {
  const user = await getSessionUserFromRequest(req);
  if (!user) {
    return {
      error: withCors(NextResponse.json({ success: false, error: "Authentication required" }, { status: 401 }), req),
    };
  }
  if (!allowedRoles.includes(user.role)) {
    return {
      error: withCors(
        NextResponse.json(
          { success: false, error: "Access denied. Insufficient role permissions for this action." },
          { status: 403 }
        ),
        req
      ),
    };
  }
  return { user };
}

export function jsonOk(req: NextRequest, body: Record<string, unknown>, status = 200): NextResponse {
  return withCors(NextResponse.json({ success: true, ...body }, { status }), req);
}

export function jsonErr(req: NextRequest, error: string, status = 400): NextResponse {
  return withCors(NextResponse.json({ success: false, error }, { status }), req);
}
