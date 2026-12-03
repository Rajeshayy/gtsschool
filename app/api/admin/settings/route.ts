import { changeAccountPassword, usesPostgresAccounts } from "@/lib/auth/accounts";
import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { mutateDb, pushActivity, readDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const u = auth.user;

  return jsonOk(req, {
    profile: {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      phone: u.phone ?? "",
      active: u.active,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    },
    school: db.school,
    stats: {
      usersCount: db.users.length,
      routesCount: db.routes.length,
      vehiclesCount: db.vehicles.length,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));

  const res = (await mutateDb((db) => {
    const user = db.users.find((u) => u.id === auth.user.id);
    if (!user) return { error: "Admin user not found", status: 404 };

    if (body.profile && typeof body.profile === "object") {
      const p = body.profile as Record<string, unknown>;
      if (typeof p.fullName === "string" && p.fullName.trim()) {
        user.fullName = p.fullName.trim();
      }
      if (p.phone !== undefined) {
        user.phone = p.phone ? String(p.phone).trim() : null;
      }
      user.updatedAt = new Date().toISOString();
    }

    if (body.school && typeof body.school === "object") {
      const s = body.school as Record<string, unknown>;
      if (typeof s.name === "string" && s.name.trim()) db.school.name = s.name.trim();
      if (typeof s.area === "string") db.school.area = s.area.trim();
      if (typeof s.address === "string") db.school.address = s.address.trim();
      if (typeof s.contactName === "string") db.school.contactName = s.contactName.trim();
      if (typeof s.contactPhone === "string") db.school.contactPhone = s.contactPhone.trim();
      if (typeof s.startTime === "string") db.school.startTime = s.startTime;
      if (typeof s.endTime === "string") db.school.endTime = s.endTime;

      if (s.thresholds && typeof s.thresholds === "object") {
        const th = s.thresholds as Record<string, unknown>;
        if (th.overspeedKmh !== undefined) db.school.thresholds.overspeedKmh = Number(th.overspeedKmh);
        if (th.stopMinutes !== undefined) db.school.thresholds.stopMinutes = Number(th.stopMinutes);
        if (th.offlineMinutes !== undefined) db.school.thresholds.offlineMinutes = Number(th.offlineMinutes);
        if (th.latePickupMin !== undefined) db.school.thresholds.latePickupMin = Number(th.latePickupMin);
        if (th.lateDropMin !== undefined) db.school.thresholds.lateDropMin = Number(th.lateDropMin);
      }

      if (s.routingReq && typeof s.routingReq === "object") {
        const rr = s.routingReq as Record<string, unknown>;
        if (rr.arriveMinutesBefore !== undefined) db.school.routingReq.arriveMinutesBefore = Number(rr.arriveMinutesBefore);
        if (rr.maxRideMinutes !== undefined) db.school.routingReq.maxRideMinutes = Number(rr.maxRideMinutes);
        if (rr.requireLadyAttendant !== undefined) db.school.routingReq.requireLadyAttendant = Boolean(rr.requireLadyAttendant);
      }
    }

    pushActivity(db, {
      type: "settings_updated",
      title: "Settings updated",
      description: "Admin profile or transport configuration updated",
      actor: user.fullName,
    });

    return {
      profile: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        phone: user.phone ?? "",
        active: user.active,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      school: db.school,
    };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { ...res, message: "Settings saved successfully" });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const currentPassword = String(body.currentPassword || "");
  const newPassword = String(body.newPassword || "");
  const confirmPassword = String(body.confirmPassword || "");

  if (!currentPassword || !newPassword || !confirmPassword) {
    return jsonErr(req, "All password fields are required.");
  }
  if (newPassword.length < 6) {
    return jsonErr(req, "New password must be at least 6 characters.");
  }
  if (newPassword !== confirmPassword) {
    return jsonErr(req, "New password and confirmation do not match.");
  }

  if (usesPostgresAccounts()) {
    const result = await changeAccountPassword(auth.user, currentPassword, newPassword);
    if (result.error) return jsonErr(req, result.error, result.status);
    return jsonOk(req, { message: "Password updated successfully" });
  }

  const res = (await mutateDb((db) => {
    const user = db.users.find((u) => u.id === auth.user.id);
    if (!user) return { error: "User not found", status: 404 };
    if (!verifyPassword(currentPassword, user.passwordHash)) {
      return { error: "Current password is incorrect.", status: 400 };
    }
    user.passwordHash = hashPassword(newPassword);
    user.updatedAt = new Date().toISOString();
    pushActivity(db, {
      type: "settings_updated",
      title: "Admin password updated",
      description: `${user.email} changed their password`,
      actor: user.fullName,
    });
    return { ok: true };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { message: "Password updated successfully" });
}
