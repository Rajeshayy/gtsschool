import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/token";
import { isRepairManagementRequest } from "@/lib/transport/repair-complaints";
import { isVehicleRepairRequest } from "@/lib/transport/vehicle-repairs";
import { isSupervisorPage } from "@/lib/transport/supervisor-navigation";
import { FLEET_TRACKING_API } from "@/lib/transport/live-tracking";
import { TRANSPORT_WORKSPACE_ROLES } from "@/lib/transport/workspace-access";

function isLocalDevMode(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  return !url || !key || key.includes("placeholder") || process.env.AUTH_MODE === "local";
}

function isPublicPath(pathname: string): boolean {
  return (
    pathname.startsWith("/login") ||
    pathname === "/" ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/unauthorized") ||
    pathname.startsWith("/api/")
  );
}

/** Keeps the session fresh and enforces route & admin role protection. */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Retired departments have no page or API access, including direct URLs.
  const retiredPaths = ["/hr", "/api/hr", "/finance", "/api/finance"];
  if (retiredPaths.some((base) => pathname === base || pathname.startsWith(`${base}/`))) {
    return new NextResponse(null, { status: 404 });
  }

  // Apply the transport supervisor allowlist before the general public API bypass.
  const externalToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const externalSession = externalToken ? await verifySessionToken(externalToken) : null;
  if (externalSession?.role === "transport_supervisor") {
    const allowed = (isSupervisorPage(pathname) && req.method === "GET") ||
      (pathname === "/api/external-transport/students" && req.method === "GET") ||
      (pathname === FLEET_TRACKING_API && req.method === "GET") ||
      isRepairManagementRequest(pathname, req.method) ||
      isVehicleRepairRequest(pathname, req.method) ||
      (pathname === "/api/auth/me" && req.method === "GET") ||
      (pathname === "/api/auth/login" && req.method === "POST") ||
      (pathname === "/api/auth/logout" && req.method === "POST") ||
      pathname === "/" || pathname === "/login" || pathname === "/unauthorized";
    if (!allowed) {
      if (pathname.startsWith("/api/")) return NextResponse.json({ success: false, error: "Access denied" }, { status: 403 });
      return NextResponse.redirect(new URL("/external-transport", req.url));
    }
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next({ request: req });
  }

  // Check our signed session cookie (works in Edge & Node runtimes)
  const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (sessionToken) {
    const payload = await verifySessionToken(sessionToken);
    if (payload) {
      if (isSupervisorPage(pathname) && !TRANSPORT_WORKSPACE_ROLES.includes(payload.role)) {
        return NextResponse.redirect(new URL("/unauthorized", req.url));
      }
      // Super Admin routes strictly restricted to SUPER_ADMIN (admin)
      if (
        (pathname.startsWith("/admin") ||
          pathname.startsWith("/super-admin") ||
          pathname.startsWith("/school-admin")) &&
        payload.role !== "admin"
      ) {
        return NextResponse.redirect(new URL("/unauthorized", req.url));
      }
      // Transport Department Portal strictly restricted to TRANSPORT_ADMIN or SUPER_ADMIN
      if (
        pathname.startsWith("/transport") &&
        payload.role !== "transport_admin" &&
        payload.role !== "admin"
      ) {
        return NextResponse.redirect(new URL("/unauthorized", req.url));
      }
      // Driver dashboard restricted to DRIVER or SUPER_ADMIN
      if (
        pathname.startsWith("/driver") &&
        payload.role !== "driver" &&
        payload.role !== "admin"
      ) {
        return NextResponse.redirect(new URL("/unauthorized", req.url));
      }
      // Parent dashboard restricted to PARENT or SUPER_ADMIN
      if (
        pathname.startsWith("/parent") &&
        payload.role !== "parent" &&
        payload.role !== "admin"
      ) {
        return NextResponse.redirect(new URL("/unauthorized", req.url));
      }
      return NextResponse.next({ request: req });
    }
  }

  if (isLocalDevMode()) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  // Fallback to Supabase Auth if configured in non-local environments
  let res = NextResponse.next({ request: req });
  try {
    const db = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
      {
        cookies: {
          getAll: () => req.cookies.getAll(),
          setAll: (list: { name: string; value: string; options?: CookieOptions }[]) => {
            list.forEach(({ name, value }) => req.cookies.set(name, value));
            res = NextResponse.next({ request: req });
            list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
          },
        },
      }
    );
    const { data: { user } } = await db.auth.getUser();
    if (!user) {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return res;
  } catch {
    return NextResponse.redirect(new URL("/login", req.url));
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)"],
};
