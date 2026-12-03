import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { updateUser, type Role } from "@/lib/db";
import { createManagedAccount, listManagedAccounts, usesPostgresAccounts, writeManagedAccount } from "@/lib/auth/accounts";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const users = (await listManagedAccounts(auth.user)).map((u) => ({
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    phone: u.phone ?? null,
    vehicleId: u.vehicleId ?? null,
    active: u.active,
    createdAt: u.createdAt,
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

  if (!fullName || !email || !password) return jsonErr(req, "Full name, email, and password are required.");
  if (!["admin", "transport_admin", "transport_supervisor", "ops", "driver", "parent"].includes(role)) return jsonErr(req, "Invalid role.");
  const user = await createManagedAccount(auth.user, { fullName, email, password, role, phone, vehicleId });
  if (!user) return jsonErr(req, "An account with this email already exists.", 409);

  return jsonOk(
    req,
    {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        phone: user.phone,
        vehicleId: user.vehicleId,
        active: user.active,
      },
    },
    201
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const userId = String(body.userId || "");
  if (!userId) return jsonErr(req, "userId is required");

  const updates: Record<string, unknown> = {};
  if (body.role !== undefined) {
    if (!["admin", "transport_admin", "transport_supervisor", "ops", "driver", "parent"].includes(body.role)) return jsonErr(req, "Invalid role.");
    updates.role = body.role;
  }
  if (body.active !== undefined) updates.active = Boolean(body.active);
  if (body.phone !== undefined) updates.phone = body.phone ? String(body.phone).trim() : null;
  if (body.vehicleId !== undefined) updates.vehicleId = body.vehicleId ? String(body.vehicleId) : null;

  if (usesPostgresAccounts()) {
    const result = await writeManagedAccount(auth.user, userId, "update", updates);
    if (result.error) return jsonErr(req, result.error, result.status);
    if (!result.user) return jsonErr(req, "User not found", 404);
    const user = result.user;
    return jsonOk(req, {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        phone: user.phone,
        vehicleId: user.vehicleId,
        active: user.active,
      },
    });
  }

  const updated = (await updateUser(userId, updates));
  if (!updated) return jsonErr(req, "User not found", 404);

  return jsonOk(req, {
    user: {
      id: updated.id,
      fullName: updated.fullName,
      email: updated.email,
      role: updated.role,
      phone: updated.phone,
      vehicleId: updated.vehicleId,
      active: updated.active,
    },
  });
}
