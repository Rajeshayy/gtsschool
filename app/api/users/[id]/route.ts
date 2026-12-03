import { listManagedAccounts, usesPostgresAccounts, writeManagedAccount } from "@/lib/auth/accounts";
import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, type Role } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const user = (await listManagedAccounts(auth.user, id))[0];
  if (!user) return jsonErr(req, "User not found", 404);

  return jsonOk(req, {
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      phone: user.phone ?? null,
      vehicleId: user.vehicleId ?? null,
      active: user.active,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
  });
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  if (usesPostgresAccounts()) {
    const input = { ...body };
    if (input.active !== undefined) input.active = Boolean(input.active);
    if (input.phone !== undefined) input.phone = input.phone ? String(input.phone).trim() : null;
    if (input.vehicleId !== undefined) input.vehicleId = input.vehicleId ? String(input.vehicleId) : null;
    const result = await writeManagedAccount(auth.user, id, "update", input);
    if (result.error) return jsonErr(req, result.error, result.status);
    const user = result.user;
    if (!user) return jsonErr(req, "User not found", 404);
    return jsonOk(req, {
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        phone: user.phone ?? null,
        vehicleId: user.vehicleId ?? null,
        active: user.active,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      message: "User updated successfully",
    });
  }
  const res = (await mutateDb((db) => {
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) return { error: "User not found", status: 404 };

    const target = db.users[idx];
    const activeAdmins = db.users.filter((u) => u.role === "admin" && u.active);
    const isLastActiveAdmin = target.role === "admin" && target.active && activeAdmins.length <= 1;

    const nextRole = body.role ? (String(body.role) as Role) : target.role;
    const nextActive = body.active !== undefined ? Boolean(body.active) : target.active;

    if (!["admin", "transport_admin", "transport_supervisor", "ops", "driver", "parent"].includes(nextRole)) {
      return { error: "Invalid role", status: 400 };
    }

    if (isLastActiveAdmin && (nextRole !== "admin" || !nextActive)) {
      return {
        error: "Cannot demote or deactivate the last active Admin account.",
        status: 400,
      };
    }

    if (typeof body.email === "string") {
      const norm = body.email.trim().toLowerCase();
      if (norm && norm !== target.email && db.users.some((u) => u.email.toLowerCase() === norm && u.id !== id)) {
        return { error: "Another user already uses this email address.", status: 409 };
      }
      if (norm) target.email = norm;
    }

    if (typeof body.fullName === "string" && body.fullName.trim()) {
      target.fullName = body.fullName.trim();
    }
    if (body.phone !== undefined) {
      target.phone = body.phone ? String(body.phone).trim() : null;
    }
    if (body.vehicleId !== undefined) {
      target.vehicleId = body.vehicleId ? String(body.vehicleId) : null;
    }
    if (typeof body.password === "string" && body.password.length > 0) {
      if (body.password.length < 6) {
        return { error: "New password must be at least 6 characters.", status: 400 };
      }
      target.passwordHash = hashPassword(body.password);
    }

    target.role = nextRole;
    target.active = nextActive;
    target.updatedAt = new Date().toISOString();

    pushActivity(db, {
      type: "user_updated",
      title: "User account updated",
      description: `${target.fullName} (${target.role}) — ${target.active ? "Active" : "Inactive"}`,
      actor: auth.user.fullName,
    });

    return {
      user: {
        id: target.id,
        fullName: target.fullName,
        email: target.email,
        role: target.role,
        phone: target.phone ?? null,
        vehicleId: target.vehicleId ?? null,
        active: target.active,
        createdAt: target.createdAt,
        updatedAt: target.updatedAt,
      },
    };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { ...res, message: "User updated successfully" });
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (usesPostgresAccounts()) {
    const result = await writeManagedAccount(auth.user, id, "delete", {});
    if (result.error) return jsonErr(req, result.error, result.status);
    return jsonOk(req, { message:"User deleted" });
  }
  const res = (await mutateDb((db) => {
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) return { error: "User not found", status: 404 };

    const target = db.users[idx];
    const activeAdmins = db.users.filter((u) => u.role === "admin" && u.active);
    if (target.role === "admin" && activeAdmins.length <= 1) {
      return { error: "Cannot delete the last active Admin account.", status: 400 };
    }

    db.users.splice(idx, 1);
    pushActivity(db, {
      type: "user_updated",
      title: "User removed",
      description: `Removed account ${target.fullName} (${target.email})`,
      actor: auth.user.fullName,
    });
    return { ok: true };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { message: "User deleted" });
}
