import { NextResponse, type NextRequest } from "next/server";

export function withCors(res: NextResponse, req?: NextRequest): NextResponse {
  const origin = req?.headers.get("origin") || "*";
  res.headers.set("Access-Control-Allow-Origin", origin);
  res.headers.set("Access-Control-Allow-Credentials", "true");
  res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return res;
}

export function corsPreflight(req: NextRequest): NextResponse {
  return withCors(new NextResponse(null, { status: 204 }), req);
}
