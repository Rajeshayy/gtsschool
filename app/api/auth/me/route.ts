import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/token";
import { findSessionAccount } from "@/lib/auth/accounts";
import { corsPreflight, withCors } from "@/lib/auth/cors";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return withCors(NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 }), req);
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    return withCors(NextResponse.json({ success: false, error: "Invalid or expired session" }, { status: 401 }), req);
  }

  const user = await findSessionAccount(payload.sub, payload.schoolId);
  if (!user || !user.active) {
    return withCors(NextResponse.json({ success: false, error: "User not found" }, { status: 404 }), req);
  }

  return withCors(
    NextResponse.json({
      success: true,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        schoolId: user.schoolId,
      },
    }),
    req
  );
}
