import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, addDaysIST, mutateDb, pushActivity, pushNotification, readDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const vehicles = db.vehicles.map((v) => {
    const drv = db.drivers.find((d) => d.id === v.driverId) || null;
    const rt = db.routes.find((r) => r.id === v.routeId || r.vehicleId === v.id) || null;
    return {
      ...v,
      active: v.active !== false && !v.inWorkshop,
      driverName: drv?.name || null,
      routeId: rt?.id || null,
      routeName: rt?.name || null,
    };
  });

  return jsonOk(req, { vehicles });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const regNo = String(body.regNo || body.vehicleNumber || "").trim().toUpperCase();
  const type = (["Bus", "Tempo Traveller", "Van"].includes(body.type) ? body.type : "Bus") as
    | "Bus"
    | "Tempo Traveller"
    | "Van";
  const seatsPermitted = Number(body.seatsPermitted || body.capacity || 40);
  const driverId = body.driverId ? String(body.driverId) : null;
  const routeId = body.routeId ? String(body.routeId) : null;
  const active = body.active !== false;

  if (!regNo || seatsPermitted <= 0) {
    return jsonErr(req, "Vehicle number and capacity are required.");
  }

  const today = todayIST();
  const res = (await mutateDb((db) => {
    if (db.vehicles.some((v) => v.regNo.toUpperCase() === regNo)) {
      return { error: `Vehicle ${regNo} already exists.`, status: 409 };
    }

    const id = `veh-${crypto.randomUUID().slice(0, 8)}`;
    const vehicle = {
      id,
      schoolId: PREMIA_SCHOOL_ID,
      regNo,
      type,
      ownership: (body.ownership === "Hire" ? "Hire" : "Owned") as "Owned" | "Hire",
      seatsPermitted,
      driverId,
      routeId,
      attendant: String(body.attendant || ""),
      attendantPhone: String(body.attendantPhone || ""),
      gpsDeviceId: String(body.gpsDeviceId || `8681230456${Math.floor(10000 + Math.random() * 89999)}`),
      rfidReaderId: String(body.rfidReaderId || ""),
      odo: Number(body.odo || 10000),
      serviceKm: 10000,
      lastServiceKm: Number(body.odo || 10000),
      lastServiceDate: today,
      fcExpiry: addDaysIST(today, 365),
      permitExpiry: addDaysIST(today, 365),
      insuranceExpiry: addDaysIST(today, 365),
      pucExpiry: addDaysIST(today, 180),
      taxExpiry: addDaysIST(today, 90),
      extinguisherExpiry: addDaysIST(today, 365),
      firstAidExpiry: addDaysIST(today, 180),
      speedGovDue: addDaysIST(today, 365),
      gpsCertExpiry: addDaysIST(today, 365),
      cctvWorking: true,
      gpsOk: true,
      inWorkshop: !active,
      active,
    };

    db.vehicles.push(vehicle);

    if (driverId) {
      const d = db.drivers.find((x) => x.id === driverId);
      if (d) d.vehicleId = id;
    }
    if (routeId) {
      const r = db.routes.find((x) => x.id === routeId);
      if (r) r.vehicleId = id;
    }

    pushActivity(db, {
      type: "vehicle_added",
      title: "Vehicle added",
      description: `${vehicle.regNo} (${vehicle.type}, ${vehicle.seatsPermitted} seats) added`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: "vehicle",
      title: "New vehicle added",
      message: `${vehicle.regNo} (${vehicle.type}) added by ${auth.user.fullName}.`,
    });

    return { vehicle };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { vehicle: res.vehicle, message: `Added vehicle ${res.vehicle.regNo}` }, 201);
}
