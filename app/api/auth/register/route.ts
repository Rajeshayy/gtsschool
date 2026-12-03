import { NextResponse, type NextRequest } from "next/server";
import type { Role } from "@/lib/db/types";
import { registerAccount } from "@/lib/auth/accounts";
import { corsPreflight, withCors } from "@/lib/auth/cors";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PUBLIC_ALLOWED_ROLES: Role[] = ["parent", "ops", "driver"];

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

    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";
    const requestedRole = typeof body.role === "string" ? body.role.trim().toLowerCase() : "parent";

    // 1. Validate required fields
    if (!fullName || !email || !password || !confirmPassword) {
      return withCors(
        NextResponse.json(
          { success: false, error: "All fields (Full Name, Email, Password, Confirm Password) are required." },
          { status: 400 }
        ),
        req
      );
    }

    if (fullName.length < 2) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Full name must be at least 2 characters long." },
          { status: 400 }
        ),
        req
      );
    }

    // 2. Validate email format
    if (!EMAIL_REGEX.test(email)) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Please enter a valid email address." },
          { status: 400 }
        ),
        req
      );
    }

    // 3. Enforce role security rule (no public admin / transport_admin self-registration)
    if (
      requestedRole === "admin" ||
      requestedRole === "transport_admin"
    ) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Privileged admin accounts cannot be self-registered publicly. Please contact the Super Admin." },
          { status: 403 }
        ),
        req
      );
    }

    if (!PUBLIC_ALLOWED_ROLES.includes(requestedRole as Role)) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Invalid user role selected." },
          { status: 400 }
        ),
        req
      );
    }

    // 4. Validate password requirements
    if (password.length < 6) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Password must be at least 6 characters long." },
          { status: 400 }
        ),
        req
      );
    }

    // 5. Confirm password matches
    if (password !== confirmPassword) {
      return withCors(
        NextResponse.json(
          { success: false, error: "Passwords do not match." },
          { status: 400 }
        ),
        req
      );
    }

    const user = await registerAccount({ fullName, email, password, role: requestedRole as Role });
    if (!user) {
      return withCors(
        NextResponse.json(
          { success: false, error: "An account with this email address already exists." },
          { status: 409 }
        ),
        req
      );
    }

    // Return the public account fields.
    return withCors(
      NextResponse.json(
        {
          success: true,
          message: "Account created successfully. You can now sign in.",
          user: {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            role: user.role,
            createdAt: user.createdAt,
          },
        },
        { status: 201 }
      ),
      req
    );
  } catch {
    console.error("Account registration failed.");
    return withCors(
      NextResponse.json(
        { success: false, error: "An unexpected error occurred during registration." },
        { status: 500 }
      ),
      req
    );
  }
}
