import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const text = String(body.text || "").trim();
  const audience = body.audience === "route" || body.audience === "bus" ? body.audience : "all";
  const routeId = body.routeId ? String(body.routeId) : undefined;
  const vehicleId = body.vehicleId ? String(body.vehicleId) : undefined;
  const channel = body.channel === "Push" || body.channel === "WhatsApp" ? body.channel : "Push + WhatsApp";

  if (!text) return jsonErr(req, "Notice text is required.");

  const notice = (await mutateDb((db) => {
    const n = {
      id: `ntc-${crypto.randomUUID().slice(0, 8)}`,
      schoolId: PREMIA_SCHOOL_ID,
      date: todayIST(),
      at: new Date().toISOString(),
      audience: audience as "all" | "route" | "bus",
      routeId,
      vehicleId,
      text,
      by: auth.user.fullName,
      channel: channel as "Push + WhatsApp" | "Push" | "WhatsApp",
    };
    db.notices.unshift(n);
    return n;
  }));

  return jsonOk(req, { notice, message: "Notice broadcast queued for Push & WhatsApp" }, 201);
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "ack_alert");

  if (action === "ack_alert") {
    const alertId = String(body.alertId || "");
    if (!alertId) return jsonErr(req, "alertId is required");
    const ok = (await mutateDb((db) => {
      const a = db.alerts.find((x) => x.id === alertId);
      if (!a) return false;
      a.acked_at = new Date().toISOString();
      return true;
    }));
    if (!ok) return jsonErr(req, "Alert not found", 404);
    return jsonOk(req, { message: "Alert acknowledged" });
  }

  if (action === "ack_panic") {
    const vehicleId = String(body.vehicleId || "");
    (await mutateDb((db) => {
      const tl = db.telemetry.find((t) => t.vehicleId === vehicleId);
      if (tl) tl.panic = false;
      db.alerts.forEach((a) => {
        if (a.kind === "sos" && a.vehicleId === vehicleId && !a.acked_at) {
          a.acked_at = new Date().toISOString();
        }
      });
    }));
    return jsonOk(req, { message: "Panic acknowledged" });
  }

  if (action === "sim_overspeed") {
    const vehicleId = String(body.vehicleId || "");
    const speed = Number(body.speed || 54);
    const res = (await mutateDb((db) => {
      const v = db.vehicles.find((x) => x.id === vehicleId);
      if (!v) return null;
      const tl = db.telemetry.find((t) => t.vehicleId === vehicleId);
      if (tl) {
        tl.speed = speed;
        tl.at = new Date().toISOString();
        tl.ignition = true;
      }
      db.alerts.unshift({
        id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        kind: "overspeed",
        severity: 0,
        vehicleId: v.id,
        message: `OVERSPEED ALERT: ${v.regNo} recorded ${speed} km/h (limit ${db.school.thresholds.overspeedKmh} km/h)`,
        created_at: new Date().toISOString(),
        acked_at: null,
      });
      return v;
    }));
    if (!res) return jsonErr(req, "Vehicle not found", 404);
    return jsonOk(req, { message: `Overspeed alert raised for ${res.regNo}` });
  }

  return jsonErr(req, "Invalid action");
}
