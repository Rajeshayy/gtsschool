import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, readDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const dateFilter = req.nextUrl.searchParams.get("date") || "";
  const statusFilter = (req.nextUrl.searchParams.get("status") || "all").toLowerCase();

  const trips = [...db.trips]
    .sort((a, b) => `${b.date}_${b.shift}`.localeCompare(`${a.date}_${a.shift}`))
    .map((t) => {
      const rt = db.routes.find((r) => r.id === t.routeId) || null;
      const veh = db.vehicles.find((v) => v.id === t.vehicleId) || null;
      const drv = db.drivers.find((d) => d.id === t.driverId) || null;
      const routeStudents = db.students.filter((s) => s.active && s.routeId === t.routeId);

      const entries = Object.values(t.log || {});
      const boardedCount = entries.filter((e) => Boolean(e.boardAt)).length;
      const droppedCount = entries.filter((e) => Boolean(e.dropAt) || e.status === "returned").length;
      const absentCount = entries.filter((e) => e.status === "absent").length;

      const status = t.endedAt ? "Completed" : t.startedAt ? "In Progress" : "Scheduled";
      const scheduledTime =
        t.shift === "AM" ? rt?.stops[0]?.time || "07:00" : rt?.stops[0]?.pmTime || "15:15";

      return {
        ...t,
        routeName: rt?.name || t.routeId,
        vehicleRegNo: veh?.regNo || "Unassigned",
        driverName: drv?.name || "Unassigned",
        status,
        scheduledTime,
        boardedCount,
        droppedCount,
        absentCount,
        totalStudents: routeStudents.length,
      };
    })
    .filter((t) => {
      if (dateFilter && t.date !== dateFilter) return false;
      if (statusFilter !== "all" && t.status.toLowerCase() !== statusFilter) return false;
      return true;
    });

  return jsonOk(req, {
    today: todayIST(),
    trips,
    routes: db.routes.map((r) => ({ id: r.id, name: r.name, vehicleId: r.vehicleId, driverId: r.driverId })),
    vehicles: db.vehicles.map((v) => ({ id: v.id, regNo: v.regNo, driverId: v.driverId })),
    drivers: db.drivers.map((d) => ({ id: d.id, name: d.name })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const date = String(body.date || todayIST()).trim();
  const routeId = String(body.routeId || "").trim();
  const shift = body.shift === "PM" ? "PM" : "AM";
  const startNow = Boolean(body.startNow);

  if (!routeId) return jsonErr(req, "Route is required.");

  const res = (await mutateDb((db) => {
    const rt = db.routes.find((r) => r.id === routeId);
    if (!rt) return { error: "Selected route not found", status: 404 };

    const vehicleId = String(body.vehicleId || rt.vehicleId || "");
    const veh = db.vehicles.find((v) => v.id === vehicleId) || db.vehicles[0];
    const driverId = String(body.driverId || rt.driverId || veh?.driverId || "");
    if (!veh) return { error: "No vehicle available for this trip", status: 400 };

    const id = `${date}_${routeId}_${shift}`;
    if (db.trips.some((t) => t.id === id)) {
      return { error: `A ${shift} trip for ${rt.name} on ${date} already exists.`, status: 409 };
    }

    const trip = {
      id,
      date,
      routeId,
      shift: shift as "AM" | "PM",
      vehicleId: veh.id,
      driverId: driverId || veh.driverId || "",
      startedAt: startNow ? new Date().toISOString() : null,
      endedAt: null,
      log: {},
    };
    db.trips.unshift(trip);

    pushActivity(db, {
      type: "trip_updated",
      title: `Trip ${startNow ? "started" : "scheduled"}`,
      description: `${rt.name} (${shift}) on ${date}`,
      actor: auth.user.fullName,
    });
    return { trip };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { trip: res.trip, message: `Trip ${res.trip.startedAt ? "started" : "scheduled"}` }, 201);
}

export async function PUT(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "").trim();
  if (!id) return jsonErr(req, "Trip id is required.");

  const res = (await mutateDb((db) => {
    const trip = db.trips.find((t) => t.id === id);
    if (!trip) return { error: "Trip not found", status: 404 };

    if (body.vehicleId !== undefined) trip.vehicleId = String(body.vehicleId);
    if (body.driverId !== undefined) trip.driverId = String(body.driverId);

    if (body.status === "Scheduled") {
      trip.startedAt = null;
      trip.endedAt = null;
    } else if (body.status === "In Progress") {
      if (!trip.startedAt) trip.startedAt = new Date().toISOString();
      trip.endedAt = null;
    } else if (body.status === "Completed") {
      if (!trip.startedAt) trip.startedAt = new Date().toISOString();
      trip.endedAt = new Date().toISOString();
    }

    const rt = db.routes.find((r) => r.id === trip.routeId);
    pushActivity(db, {
      type: "trip_updated",
      title: "Trip schedule updated",
      description: `${rt?.name || trip.routeId} (${trip.shift} · ${trip.date}) -> ${trip.endedAt ? "Completed" : trip.startedAt ? "In Progress" : "Scheduled"}`,
      actor: auth.user.fullName,
    });
    return { trip };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { trip: res.trip, message: "Trip updated" });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) return jsonErr(req, "Trip id query param is required");

  const removed = (await mutateDb((db) => {
    const idx = db.trips.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const [r] = db.trips.splice(idx, 1);
    pushActivity(db, {
      type: "trip_updated",
      title: "Trip removed",
      description: `Removed trip ${r.date} (${r.shift})`,
      actor: auth.user.fullName,
    });
    return r;
  }));

  if (!removed) return jsonErr(req, "Trip not found", 404);
  return jsonOk(req, { message: "Trip deleted" });
}
