import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth/token";
import { corsPreflight, withCors } from "@/lib/auth/cors";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const res = NextResponse.json({ success: true, message: "Signed out" });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return withCors(res, req);
}

export async function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/login", req.url));
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
