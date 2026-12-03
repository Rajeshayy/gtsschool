import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const uid = String(body.uid || "").replace(/\s+/g, "").toUpperCase();
  const vehicleId = String(body.vehicleId || "");
  const shift = body.shift === "PM" ? "PM" : "AM";
  const eventId = String(body.eventId || crypto.randomUUID());

  if (!uid || !vehicleId) return jsonErr(req, "uid and vehicleId are required");

  const today = todayIST();
  const res = (await mutateDb((db) => {
    // Idempotency check
    const existingTap = db.taps.find((t) => t.eventId === eventId);
    if (existingTap) {
      return { duplicate: true, tap: existingTap, message: "Duplicate tap ignored (idempotent)" };
    }

    const vehicle = db.vehicles.find((v) => v.id === vehicleId && v.schoolId === auth.user.schoolId);
    if (!vehicle) return { error: "Vehicle not found", status: 404 };

    const route = db.routes.find((r) => r.id === vehicle.routeId && r.schoolId === auth.user.schoolId && r.active !== false) ??
      db.routes.find((r) => r.vehicleId === vehicle.id && r.schoolId === auth.user.schoolId && r.active !== false);
    const student = db.students.find((s) => s.schoolId === auth.user.schoolId && s.rfid?.toUpperCase() === uid && s.active);
    const now = new Date().toISOString();
    const tl = (db.trackingLogs ?? []).filter(point => point.vehicleId === vehicle.id && point.source !== "manual")
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
    const lat = tl?.lat ?? null;
    const lng = tl?.lng ?? null;

    if (!student) {
      const tap = {
        id: `tap-${crypto.randomUUID().slice(0, 8)}`,
        eventId,
        at: now,
        uid,
        vehicleId,
        routeId: route?.id ?? null,
        studentId: null,
        studentName: "Unknown card",
        shift: shift as "AM" | "PM",
        dir: "unknown" as const,
        flag: "unknown-card" as const,
        lat,
        lng,
      };
      db.taps.unshift(tap);
      db.alerts.unshift({
        id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        kind: "wrong_bus",
        severity: 1,
        vehicleId,
        message: `Unknown RFID card (${uid}) tapped on ${vehicle.regNo}`,
        created_at: now,
        acked_at: null,
      });
      return { tap, message: `Unknown card ${uid} logged and flagged` };
    }

    if (student.rfidStatus === "Lost" || student.rfidStatus === "Blocked") {
      const tap = {
        id: `tap-${crypto.randomUUID().slice(0, 8)}`,
        eventId,
        at: now,
        uid,
        vehicleId,
        routeId: route?.id ?? null,
        studentId: student.id,
        studentName: student.name,
        shift: shift as "AM" | "PM",
        dir: "unknown" as const,
        flag: "lost-card" as const,
        lat,
        lng,
      };
      db.taps.unshift(tap);
      db.alerts.unshift({
        id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        kind: "wrong_bus",
        severity: 0,
        vehicleId,
        message: `${student.rfidStatus} card (${uid}) belonging to ${student.name} was tapped on ${vehicle.regNo}!`,
        created_at: now,
        acked_at: null,
      });
      return { tap, message: `${student.rfidStatus} card alert triggered for ${student.name}` };
    }

    const wrongBus = !route || !student.routeId || student.routeId !== route.id;
    if (wrongBus) {
      db.alerts.unshift({
        id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        kind: "wrong_bus",
        severity: 0,
        vehicleId,
        message: `WRONG BUS: ${student.name} tapped onto ${vehicle.regNo} (${route?.name || "Unknown route"}) instead of their assigned route!`,
        created_at: now,
        acked_at: null,
      });
    }

    // Ensure trip exists or create active trip for simulation
    const targetRouteId = route?.id;
    let trip = wrongBus ? undefined : db.trips.find((t) => t.date === today && t.routeId === targetRouteId && t.vehicleId === vehicleId && t.shift === shift && !t.endedAt);
    if (!trip && targetRouteId && !wrongBus && process.env.NODE_ENV !== "production" &&
        !db.trips.some(t => t.date === today && t.routeId === targetRouteId && t.shift === shift)) {
      trip = {
        id: `${today}_${targetRouteId}_${shift}`,
        date: today,
        routeId: targetRouteId,
        shift,
        vehicleId,
        driverId: vehicle.driverId,
        startedAt: now,
        endedAt: null,
        log: {},
      };
      db.trips.push(trip);
    }

    const existingLog = trip?.log[student.id];
    let dir: "in" | "out" = "in";
    if (existingLog?.boardAt && !existingLog.dropAt) {
      dir = "out";
      if (trip) {
        trip.log[student.id] = {
          ...existingLog,
          status: shift === "AM" ? "atschool" : "dropped",
          dropAt: now,
          dropStop: shift === "AM" ? db.school.name : student.stop,
          rfidOut: true,
        };
      }
    } else if (trip) {
      trip.log[student.id] = {
        status: "boarded",
        boardAt: now,
        boardStop: shift === "AM" ? student.stop : db.school.name,
        rfid: true,
        ...(shift === "PM" ? { otp: String(crypto.randomInt(1000, 10000)) } : {}),
      };
    }

    const tap = {
      id: `tap-${crypto.randomUUID().slice(0, 8)}`,
      eventId,
      at: now,
      uid,
      vehicleId,
      routeId: targetRouteId ?? null,
      studentId: student.id,
      studentName: student.name,
      shift: shift as "AM" | "PM",
      dir,
      flag: wrongBus ? ("wrong-bus" as const) : null,
      lat,
      lng,
    };
    db.taps.unshift(tap);

    return {
      tap,
      message: wrongBus
        ? `Wrong-bus alert: ${student.name} tapped onto ${vehicle.regNo}`
        : trip ? `${student.name} tapped ${dir.toUpperCase()} on ${vehicle.regNo}` : "Tap logged without attendance because there is no active trip.",
    };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Tap failed", res.status || 400);
  return jsonOk(req, res, 201);
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const studentId = String(body.studentId || "");

  const res = (await mutateDb((db) => {
    if (action === "issue_missing") {
      let count = 0;
      db.students.forEach((s) => {
        if (s.active && !s.rfid) {
          s.rfid = `E2003412${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
          s.rfidStatus = "Active";
          count++;
        }
      });
      return { count, message: count ? `Issued ${count} new RFID cards` : "All students already have cards" };
    }

    const st = db.students.find((s) => s.id === studentId);
    if (!st) return { error: "Student not found" };

    if (action === "toggle_lost") {
      st.rfidStatus = st.rfidStatus === "Lost" ? "Active" : "Lost";
      return { student: st, message: `${st.name}'s card marked ${st.rfidStatus}` };
    }
    if (action === "replace") {
      st.rfid = `E2003412${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      st.rfidStatus = "Active";
      return { student: st, message: `Old card blocked, new card ${st.rfid} issued to ${st.name}` };
    }
    return { error: "Invalid RFID card action" };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", 400);
  return jsonOk(req, res);
}
