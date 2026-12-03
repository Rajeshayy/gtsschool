import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { type Role } from "@/lib/db";
import { createManagedAccount, listManagedAccounts } from "@/lib/auth/accounts";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const roleFilter = (req.nextUrl.searchParams.get("role") || "all").toLowerCase();

  const users = (await listManagedAccounts(auth.user))
    .filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (q && !`${u.fullName} ${u.email} ${u.phone || ""}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      phone: u.phone ?? null,
      vehicleId: u.vehicleId ?? null,
      active: u.active,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

  return jsonOk(req, { users });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const fullName = String(body.fullName || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const role = String(body.role || "parent") as Role;
  const phone = body.phone ? String(body.phone).trim() : null;
  const vehicleId = body.vehicleId ? String(body.vehicleId) : null;
  const active = body.active !== false;

  if (!fullName || !email || !password) {
    return jsonErr(req, "Full name, email, and password are required.");
  }
  if (!EMAIL_REGEX.test(email)) {
    return jsonErr(req, "Please enter a valid email address.");
  }
  if (password.length < 6) {
    return jsonErr(req, "Password must be at least 6 characters.");
  }
  if (!["admin", "transport_admin", "transport_supervisor", "ops", "driver", "parent"].includes(role)) {
    return jsonErr(req, "Invalid role.");
  }
  const user = await createManagedAccount(auth.user, { fullName, email, password, role, phone, vehicleId, active });
  if (!user) return jsonErr(req, "A user with this email already exists.", 409);

  return jsonOk(
    req,
    {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        phone: user.phone ?? null,
        vehicleId: user.vehicleId ?? null,
        active: user.active,
        createdAt: user.createdAt,
      },
      message: `Created ${role} user ${user.fullName}`,
    },
    201
  );
}
