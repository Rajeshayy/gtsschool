import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PT_ITEMS, mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function generateOtp(): string {
  const num = crypto.randomInt(1000, 10000);
  return String(num);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const today = todayIST();

  if (action === "start") {
    const routeId = String(body.routeId || "");
    const shift = body.shift === "PM" ? "PM" : "AM";
    if (!routeId) return jsonErr(req, "routeId is required");

    const res = (await mutateDb((db) => {
      const route = db.routes.find((r) => r.id === routeId);
      if (!route) return { error: "Route not found", status: 404 };
      const vehicleId = String(body.vehicleId || route.vehicleId || "");
      const vehicle = db.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) return { error: "No bus assigned to this route", status: 400 };

      // Rule 6: Holiday check
      const holiday = db.calendar.find((c) => c.date === today && c.noTransport);
      if (holiday) {
        return { error: `No transport today (${holiday.title}). Trip cannot be started on a holiday.`, status: 400 };
      }

      if (vehicle.inWorkshop) {
        return { error: `${vehicle.regNo} is marked in workshop. Request a substitute bus.`, status: 400 };
      }

      // Rule 2: Pre-trip safety checklist gate
      const check = db.checks.find((c) => c.date === today && c.vehicleId === vehicle.id && c.shift === shift);
      if (!check) {
        return { error: "Pre-trip 13-point safety check must be submitted before starting the trip.", status: 400 };
      }

      const criticalFails = PT_ITEMS.filter((it) => it.critical && check.items[it.key] === "fail");
      if (criticalFails.length > 0) {
        return {
          error: `Trip blocked by failed critical check: ${criticalFails.map((c) => c.label).join(", ")}. Transport manager notified.`,
          status: 400,
        };
      }

      const tripId = `${today}_${route.id}_${shift}`;
      let trip = db.trips.find((t) => t.id === tripId);
      if (!trip) {
        trip = {
          id: tripId,
          date: today,
          routeId: route.id,
          shift,
          vehicleId: vehicle.id,
          driverId: vehicle.driverId,
          startedAt: new Date().toISOString(),
          endedAt: null,
          log: {},
        };
        db.trips.push(trip);
      } else if (!trip.startedAt) {
        trip.startedAt = new Date().toISOString();
        trip.endedAt = null;
      }

      // Update vehicle telemetry as running
      const tlIdx = db.telemetry.findIndex((t) => t.vehicleId === vehicle.id);
      const firstStop = route.stops[0];
      if (tlIdx !== -1) {
        db.telemetry[tlIdx] = {
          ...db.telemetry[tlIdx],
          at: new Date().toISOString(),
          ignition: true,
          speed: 24,
          source: "device",
        };
      } else if (firstStop) {
        db.telemetry.push({
          vehicleId: vehicle.id,
          at: new Date().toISOString(),
          lat: firstStop.lat,
          lng: firstStop.lng,
          speed: 24,
          ignition: true,
          gsm: 4,
          battery: 13.5,
          odo: vehicle.odo,
          panic: false,
          source: "device",
        });
      }

      return { trip };
    }));

    if ("error" in res) return jsonErr(req, res.error || "Cannot start trip", res.status || 400);
    return jsonOk(req, { trip: res.trip });
  }

  if (action === "end") {
    const tripId = String(body.tripId || "");
    const force = Boolean(body.force);
    if (!tripId) return jsonErr(req, "tripId is required");

    const res = (await mutateDb((db) => {
      const trip = db.trips.find((t) => t.id === tripId);
      if (!trip) return { error: "Trip not found", status: 404 };

      const stillOnBus = Object.entries(trip.log).filter(
        ([, entry]) => entry.boardAt && !entry.dropAt && entry.status !== "absent" && entry.status !== "returned"
      );

      if (stillOnBus.length > 0 && !force) {
        const names = stillOnBus
          .map(([sid]) => db.students.find((s) => s.id === sid)?.name || "Student")
          .join(", ");
        return {
          requiresConfirmation: true,
          stillOnBusCount: stillOnBus.length,
          names,
          error: `${stillOnBus.length} student(s) still on bus (${names}). Tap them out before ending trip or confirm seat check.`,
          status: 409,
        };
      }

      trip.endedAt = new Date().toISOString();

      if (stillOnBus.length > 0) {
        const vehicle = db.vehicles.find((v) => v.id === trip.vehicleId);
        const names = stillOnBus
          .map(([sid]) => db.students.find((s) => s.id === sid)?.name || "Student")
          .join(", ");
        db.alerts.unshift({
          id: `alt-${crypto.randomUUID().slice(0, 8)}`,
          kind: "left_on_bus",
          severity: 0,
          vehicleId: trip.vehicleId,
          routeId: trip.routeId,
          message: `CRITICAL: Child still on bus alert on ${vehicle?.regNo || "bus"} (${trip.shift} trip ended with ${names} not tapped out)!`,
          created_at: new Date().toISOString(),
          acked_at: null,
        });
      }

      const tl = db.telemetry.find((t) => t.vehicleId === trip.vehicleId);
      if (tl) {
        tl.speed = 0;
        tl.ignition = false;
        tl.at = new Date().toISOString();
      }

      return { trip };
    }));

    if ("error" in res) {
      return jsonErr(req, res.error || "Error ending trip", res.status || 400);
    }
    return jsonOk(req, { trip: res.trip });
  }

  if (action === "mark") {
    const tripId = String(body.tripId || "");
    const studentId = String(body.studentId || "");
    const markKind = String(body.kind || "");
    const otpInput = String(body.otp || "").trim();

    if (!tripId || !markKind) return jsonErr(req, "tripId and kind are required");

    const res = (await mutateDb((db) => {
      const trip = db.trips.find((t) => t.id === tripId);
      if (!trip) return { error: "Start the trip first before marking attendance.", status: 400 };
      const route = db.routes.find(item => item.id === trip.routeId && item.schoolId === auth.user.schoolId);
      const vehicle = db.vehicles.find(item => item.id === trip.vehicleId && item.schoolId === auth.user.schoolId);
      if (!route || !vehicle) return { error: "Trip not found in this school.", status: 404 };
      if (auth.user.role === "driver" && auth.user.vehicleId !== trip.vehicleId &&
          !db.drivers.some(driver => driver.schoolId === auth.user.schoolId && driver.userId === auth.user.id && driver.id === trip.driverId)) {
        return { error: "This trip is assigned to another driver.", status: 403 };
      }
      if (trip.endedAt) return { error: "This trip has already ended.", status: 400 };

      const now = new Date().toISOString();

      if (markKind === "am_drop_all") {
        let count = 0;
        Object.entries(trip.log).forEach(([sid, entry]) => {
          if (entry.boardAt && !entry.dropAt) {
            trip.log[sid] = {
              ...entry,
              status: "atschool",
              dropAt: now,
              dropStop: db.school.name,
            };
            count++;
          }
        });
        return { trip, updatedCount: count };
      }

      const student = db.students.find((s) => s.id === studentId && s.schoolId === auth.user.schoolId);
      if (!student) return { error: "Student not found", status: 404 };

      if ((!student.active || student.routeId !== trip.routeId || route.active === false) &&
          (markKind === "board" || markKind === "absent" || !trip.log[studentId])) {
        return { error: "The student is not enrolled on this bus route.", status: 403 };
      }
      if (markKind === "board") {
        trip.log[studentId] = {
          status: "boarded",
          boardAt: now,
          boardStop: trip.shift === "AM" ? student.pickupLocation || student.stop : db.school.name,
          ...(trip.shift === "PM" ? { otp: generateOtp() } : {}),
        };
      } else if (markKind === "absent") {
        trip.log[studentId] = { status: "absent", at: now };
      } else if (markKind === "undo") {
        delete trip.log[studentId];
      } else if (markKind === "drop_otp") {
        const current = trip.log[studentId];
        if (!current?.boardAt || current.status === "absent") return { error: "Student is not boarded on this trip.", status: 400 };
        if (current.otp && otpInput !== current.otp) {
          return { error: "Drop OTP does not match. Ask the parent for the 4-digit OTP shown on their screen.", status: 400 };
        }
        trip.log[studentId] = {
          ...current,
          status: "dropped",
          dropAt: now,
          dropStop: student.dropStop || student.pickupLocation || student.stop,
          otpOk: true,
        };
      } else if (markKind === "returned") {
        const current = trip.log[studentId];
        if (!current?.boardAt || current.status === "absent") return { error: "Student is not boarded on this trip.", status: 400 };
        trip.log[studentId] = {
          ...current,
          status: "returned",
          dropAt: now,
          dropStop: "Returned to school",
          otpOk: false,
        };
      } else {
        return { error: "Unsupported mark action", status: 400 };
      }

      return { trip };
    }));

    if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
    return jsonOk(req, { trip: res.trip });
  }

  if (action === "sos") {
    const vehicleId = String(body.vehicleId || "");
    const tripId = String(body.tripId || "");
    const res = (await mutateDb((db) => {
      const v = db.vehicles.find((x) => x.id === vehicleId);
      const now = new Date().toISOString();
      if (tripId) {
        const t = db.trips.find((x) => x.id === tripId);
        if (t) t.sos = { at: now, by: auth.user.fullName };
      }
      const tl = db.telemetry.find((x) => x.vehicleId === vehicleId);
      if (tl) tl.panic = true;

      db.alerts.unshift({
        id: `alt-${crypto.randomUUID().slice(0, 8)}`,
        kind: "sos",
        severity: 0,
        vehicleId,
        message: `SOS PANIC TRIGGERED on ${v?.regNo || "Bus"} by ${auth.user.fullName}! Control room & school notified immediately.`,
        created_at: now,
        acked_at: null,
      });
      return { ok: true };
    }));
    return jsonOk(req, res);
  }

  if (action === "resolve_sos") {
    const vehicleId = String(body.vehicleId || "");
    const tripId = String(body.tripId || "");
    (await mutateDb((db) => {
      if (tripId) {
        const t = db.trips.find((x) => x.id === tripId);
        if (t?.sos) {
          t.sos.resolvedAt = new Date().toISOString();
          t.sos.resolvedBy = auth.user.fullName;
        }
      }
      const tl = db.telemetry.find((x) => x.vehicleId === vehicleId);
      if (tl) tl.panic = false;
      db.alerts.forEach((a) => {
        if (a.kind === "sos" && (!vehicleId || a.vehicleId === vehicleId) && !a.acked_at) {
          a.acked_at = new Date().toISOString();
        }
      });
    }));
    return jsonOk(req, { message: "SOS alert marked handled" });
  }

  if (action === "save_stop_gps") {
    const routeId = String(body.routeId || "");
    const stopName = String(body.stopName || "");
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!routeId || !stopName || Number.isNaN(lat) || Number.isNaN(lng)) {
      return jsonErr(req, "routeId, stopName, lat, and lng are required");
    }
    const ok = (await mutateDb((db) => {
      const r = db.routes.find((x) => x.id === routeId);
      const st = r?.stops.find((s) => s.name === stopName);
      if (!st) return false;
      st.lat = lat;
      st.lng = lng;
      return true;
    }));
    if (!ok) return jsonErr(req, "Route or stop not found", 404);
    return jsonOk(req, { message: `GPS saved for ${stopName}` });
  }

  return jsonErr(req, "Invalid trip action");
}
