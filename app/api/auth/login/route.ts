import { NextResponse, type NextRequest } from "next/server";
import type { Role } from "@/lib/db/types";
import { findLoginAccount } from "@/lib/auth/accounts";
import { verifyPassword } from "@/lib/auth/password";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth/token";
import { corsPreflight, withCors } from "@/lib/auth/cors";

function getDashboardRouteForRole(role: Role): string {
  switch (role) {
    case "admin":
      return "/admin/dashboard";
    case "transport_supervisor":
      return "/external-transport";
    case "transport_admin":
      return "/transport/dashboard";
    case "driver":
      return "/driver/dashboard";
    case "parent":
      return "/parent/dashboard";
    case "ops":
    default:
      return "/today";
  }
}

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return withCors(
        NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 }),
        req
      );
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    // 1. Validate missing fields
    if (!email || !password) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Please enter both email and password." },
          { status: 400 }
        ),
        req
      );
    }

    // 2. Find user by email
    const user = await findLoginAccount(email);
    if (!user) {
      return withCors(
        NextResponse.json(
          { success: false, error: "User not found. Please check your email or register a new account." },
          { status: 401 }
        ),
        req
      );
    }

    // 3. Check if account is active
    if (!user.active) {
      if (user.role === "driver") {
        return withCors(
          NextResponse.json(
            { success: false, error: "Your driver account is inactive. Please contact the Transport Administrator." },
            { status: 403 }
          ),
          req
        );
      }
      return withCors(
        NextResponse.json(
          { success: false, error: "Your account has been deactivated. Contact the school admin." },
          { status: 403 }
        ),
        req
      );
    }

    // 3b. If user is a driver, verify that linked driver profile is active
    if (user.driverInactive) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Your driver account is inactive. Please contact the Transport Administrator." },
          { status: 403 },
        ),
        req
      );
    }

    // 4. Verify password
    const valid = verifyPassword(password, user.passwordHash);
    if (!valid) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Incorrect password. Please try again." },
          { status: 401 }
        ),
        req
      );
    }

    // 5. Generate session token
    const token = await createSessionToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
      schoolId: user.schoolId,
    });

    const redirectTo = getDashboardRouteForRole(user.role);

    // 6. Set secure HTTP-only cookie and return response
    const res = NextResponse.json(
      {
        success: true,
        message: "Signed in successfully",
        user: {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
        },
        redirectTo,
      },
      { status: 200 }
    );

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      secure: process.env.NODE_ENV === "production",
    });

    return withCors(res, req);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const reason = message.includes("Configure School_project") ? "Missing or incorrect NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY" :
      message.includes("Invalid API key") ? "SUPABASE_SECRET_KEY is invalid for School_project" :
      message.includes("SESSION_SECRET") ? "SESSION_SECRET must be a unique value of at least 32 characters" :
      message.includes("runtime database configuration") ? "Use PREMIA_ACCOUNT_STORE=supabase; the legacy postgres configuration is not supported for School_project" :
      message.includes("Supabase database read failed") ? "Supabase database read failed; check the server key, RPC permissions, and network connection" :
      message.includes("invalid portal database") ? "Supabase portal data is missing or invalid" : "Unexpected login error";
    console.error("Login failed:", reason);
    return withCors(
      NextResponse.json(
        { success: false, error: "An unexpected error occurred during sign in." },
        { status: 500 }
      ),
      req
    );
  }
}
