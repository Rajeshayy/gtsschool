import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PT_ITEMS, mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

const JOB_TYPE_MAP: Record<string, string> = {
  brakes: "Brakes",
  tyres: "Tyres",
  doors: "Doors / emergency exit",
  cctv: "CCTV / GPS",
  gps: "CCTV / GPS",
  governor: "Speed governor",
  clean: "Body / seats",
  lights: "Electrical / lights",
  horn: "Horn / wipers",
};

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const vehicleId = String(body.vehicleId || "").trim();
  const shift = body.shift === "PM" ? "PM" : "AM";
  const items = (body.items || {}) as Record<string, "ok" | "fail">;
  const note = String(body.note || "").trim();

  if (!vehicleId) return jsonErr(req, "vehicleId is required");

  const missing = PT_ITEMS.filter((it) => items[it.key] !== "ok" && items[it.key] !== "fail");
  if (missing.length > 0) {
    return jsonErr(req, `All 13 safety items must be checked (${missing.length} remaining).`);
  }

  const today = todayIST();
  const res = (await mutateDb((db) => {
    const vehicle = db.vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return { error: "Vehicle not found" };

    const checkId = `${today}_${vehicleId}_${shift}`;
    const check = {
      id: checkId,
      date: today,
      vehicleId,
      shift: shift as "AM" | "PM",
      items,
      note,
      by: auth.user.fullName,
      at: new Date().toISOString(),
    };

    const existingIdx = db.checks.findIndex((c) => c.id === checkId);
    if (existingIdx !== -1) db.checks[existingIdx] = check;
    else db.checks.push(check);

    const fails = PT_ITEMS.filter((it) => items[it.key] === "fail");
    const criticalFails = fails.filter((it) => it.critical);
    const blocked = criticalFails.length > 0;

    // Auto-open repair jobs for failed mechanical/equipment items
    for (const fail of fails) {
      if (fail.key in JOB_TYPE_MAP) {
        const alreadyOpen = db.jobs.some(
          (j) => j.vehicleId === vehicleId && j.status !== "Closed" && j.desc.includes(fail.label)
        );
        if (!alreadyOpen) {
          db.jobs.push({
            id: `job-${crypto.randomUUID().slice(0, 8)}`,
            vehicleId,
            type: JOB_TYPE_MAP[fail.key],
            desc: `Pre-trip check: ${fail.label}${note ? ` — ${note}` : ""}`,
            status: "Reported",
            openedOn: today,
            odo: vehicle.odo,
            by: auth.user.fullName,
          });
        }
      }
    }

    if (blocked) {
      db.alerts.unshift({
        id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        kind: "check_failed",
        severity: 0,
        vehicleId,
        message: `${vehicle.regNo} failed ${shift} pre-trip check (${criticalFails.map((c) => c.label).join(", ")}). Trip blocked — assign substitute bus.`,
        created_at: new Date().toISOString(),
        acked_at: null,
      });
    }

    return { check, blocked, criticalFails: criticalFails.map((c) => c.label), fails: fails.map((f) => f.label) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", 404);
  return jsonOk(req, res, 201);
}
