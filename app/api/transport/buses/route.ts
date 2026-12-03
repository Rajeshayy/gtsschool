import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import {
  PREMIA_SCHOOL_ID,
  addDaysIST,
  isDriverLicenseExpired,
  mutateDb,
  pushActivity,
  pushNotification,
  readDb,
  todayIST,
} from "@/lib/db";
import type { VehicleOperationalStatus } from "@/lib/db/types";
import { TRANSPORT_ALLOWED_ROLES, enrichBus } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

const VALID_STATUSES: VehicleOperationalStatus[] = [
  "Active",
  "In Service",
  "Maintenance",
  "Inactive",
];

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const statusFilter = req.nextUrl.searchParams.get("status") || "all";
  const typeFilter = req.nextUrl.searchParams.get("type") || "all";

  const buses = db.vehicles
    .map((v) => enrichBus(v, db))
    .filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (typeFilter !== "all" && b.type !== typeFilter) return false;
      if (
        q &&
        !`${b.busNumber} ${b.regNo} ${b.driverName || ""} ${b.routeName || ""} ${b.gpsDeviceId}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

  return jsonOk(req, { buses });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const regNo = String(body.regNo || body.registrationNumber || "")
    .trim()
    .toUpperCase();
  const busNumber = String(body.busNumber || "").trim().toUpperCase();
  const type = (
    ["Bus", "Tempo Traveller", "Van"].includes(body.type) ? body.type : "Bus"
  ) as "Bus" | "Tempo Traveller" | "Van";
  const capacity = Number(body.capacity ?? body.seatsPermitted ?? 40);
  const driverId = body.driverId ? String(body.driverId) : null;
  const routeId = body.routeId ? String(body.routeId) : null;
  const status: VehicleOperationalStatus = VALID_STATUSES.includes(body.status)
    ? body.status
    : "Active";

  if (!regNo || capacity <= 0) {
    return jsonErr(req, "Registration number and valid capacity are required.");
  }

  const today = todayIST();
  const res = (await mutateDb((db) => {
    if (db.vehicles.some((v) => v.regNo.toUpperCase() === regNo)) {
      return { error: `Bus ${regNo} already exists.`, status: 409 };
    }

    if (driverId) {
      const drv = db.drivers.find((d) => d.id === driverId);
      if (!drv) return { error: "Selected driver not found.", status: 404 };
      if (
        (status === "Active" || status === "In Service") &&
        isDriverLicenseExpired(drv.licenceExpiry)
      ) {
        return {
          error: `Cannot assign driver ${drv.name} to an active bus — driving license expired on ${drv.licenceExpiry}.`,
          status: 400,
        };
      }
    }

    const id = `veh-${crypto.randomUUID().slice(0, 8)}`;
    const isMaint = status === "Maintenance";
    const isActive = status === "Active" || status === "In Service";

    const vehicle = {
      id,
      schoolId: PREMIA_SCHOOL_ID,
      busNumber: busNumber || `BUS-${String(db.vehicles.length + 1).padStart(2, "0")}`,
      regNo,
      type,
      ownership: (body.ownership === "Hire" ? "Hire" : "Owned") as "Owned" | "Hire",
      seatsPermitted: capacity,
      driverId,
      routeId,
      attendant: String(body.attendant || ""),
      attendantPhone: String(body.attendantPhone || ""),
      gpsDeviceId: String(
        body.gpsDeviceId || `8681230456${Math.floor(10000 + Math.random() * 89999)}`
      ),
      rfidReaderId: String(body.rfidReaderId || ""),
      odo: Number(body.odo || 10000),
      serviceKm: 10000,
      lastServiceKm: Number(body.odo || 10000),
      lastServiceDate: String(body.lastServiceDate || today),
      nextServiceDate: String(body.nextServiceDate || addDaysIST(today, 90)),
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
      gpsOk: Boolean(body.gpsDeviceId),
      inWorkshop: isMaint,
      status,
      active: isActive,
    };

    db.vehicles.push(vehicle);

    if (driverId) {
      db.drivers.forEach((d) => {
        if (d.vehicleId === id) d.vehicleId = null;
      });
      const drv = db.drivers.find((d) => d.id === driverId);
      if (drv) drv.vehicleId = id;
    }
    if (routeId) {
      db.routes.forEach((r) => {
        if (r.vehicleId === id) r.vehicleId = null;
      });
      const rt = db.routes.find((r) => r.id === routeId);
      if (rt) rt.vehicleId = id;
    }

    pushActivity(db, {
      type: "vehicle_added",
      title: "Bus added",
      description: `${vehicle.busNumber} (${vehicle.regNo}) · ${status}`,
      actor: auth.user.fullName,
    });
    pushNotification(db, {
      category: status === "Maintenance" ? "maintenance" : "vehicle",
      title: "Bus added to fleet",
      message: `${vehicle.busNumber} (${vehicle.regNo}) registered with status ${status}.`,
    });

    return { bus: enrichBus(vehicle, db, today) };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { bus: res.bus, message: `Added bus ${res.bus.regNo}` }, 201);
}
