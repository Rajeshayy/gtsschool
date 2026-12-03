import { changeAccountPassword, usesPostgresAccounts } from "@/lib/auth/accounts";
import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { mutateDb, pushActivity, readDb } from "@/lib/db";
import { createDefaultTransportSettings } from "@/lib/db/seed";
import { TRANSPORT_ALLOWED_ROLES } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

/** Transport-department-only configuration + current Transport Admin profile & password update. */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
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
    },
    transportSettings: db.transportSettings || createDefaultTransportSettings(),
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));

  const res = (await mutateDb((db) => {
    const user = db.users.find((u) => u.id === auth.user.id);
    if (!user) return { error: "Account not found", status: 404 };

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

    if (!db.transportSettings) {
      db.transportSettings = createDefaultTransportSettings();
    }
    if (body.transportSettings && typeof body.transportSettings === "object") {
      const s = body.transportSettings as Record<string, unknown>;
      const cur = db.transportSettings;
      if (typeof s.departmentName === "string" && s.departmentName.trim()) {
        cur.departmentName = s.departmentName.trim();
      }
      if (typeof s.contactName === "string") cur.contactName = s.contactName.trim();
      if (typeof s.contactPhone === "string") cur.contactPhone = s.contactPhone.trim();
      if (typeof s.operatingStart === "string") cur.operatingStart = s.operatingStart;
      if (typeof s.operatingEnd === "string") cur.operatingEnd = s.operatingEnd;
      if (s.notifyDelays !== undefined) cur.notifyDelays = Boolean(s.notifyDelays);
      if (s.notifyGpsOffline !== undefined) cur.notifyGpsOffline = Boolean(s.notifyGpsOffline);
      if (s.notifyMaintenance !== undefined) cur.notifyMaintenance = Boolean(s.notifyMaintenance);
      if (s.notifyRouteChanges !== undefined) cur.notifyRouteChanges = Boolean(s.notifyRouteChanges);
      if (s.notifyEmergency !== undefined) cur.notifyEmergency = Boolean(s.notifyEmergency);
      if (s.defaultPreTripRequired !== undefined) {
        cur.defaultPreTripRequired = Boolean(s.defaultPreTripRequired);
      }
      if (s.defaultMaxSpeedKmh != null) {
        const spd = Number(s.defaultMaxSpeedKmh);
        if (spd >= 20 && spd <= 100) cur.defaultMaxSpeedKmh = spd;
      }
      if (s.gpsStaleMinutes != null) {
        const mins = Number(s.gpsStaleMinutes);
        if (mins >= 1 && mins <= 60) cur.gpsStaleMinutes = mins;
      }
    }

    pushActivity(db, {
      type: "settings_updated",
      title: "Transport settings updated",
      description: "Transport department operating hours or notification preferences updated",
      actor: user.fullName,
    });

    return {
      profile: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        phone: user.phone ?? "",
      },
      transportSettings: db.transportSettings,
    };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { ...res, message: "Transport settings saved" });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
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
      title: "Transport Admin password changed",
      description: `${user.email} updated their account password`,
      actor: user.fullName,
    });
    return { ok: true };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { message: "Password updated successfully" });
}
