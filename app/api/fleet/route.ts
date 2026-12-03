import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { PREMIA_SCHOOL_ID, addDaysIST, mutateDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["driver", "admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const today = todayIST();

  if (action === "log_fuel") {
    const vehicleId = String(body.vehicleId || "");
    const date = String(body.date || today);
    const litres = Number(body.litres);
    const amount = Number(body.amount);
    const odo = Number(body.odo);
    const note = String(body.note || "").trim();
    const paidBy = String(body.paidBy || "Diesel coupon");

    if (!vehicleId || !litres || litres <= 0 || !amount || amount <= 0) {
      return jsonErr(req, "Vehicle, litres, and amount are required.");
    }

    const res = (await mutateDb((db) => {
      const v = db.vehicles.find((x) => x.id === vehicleId);
      if (!v) return { error: "Vehicle not found", status: 404 };
      if (odo > 0 && odo > v.odo) v.odo = odo;

      const log = {
        id: `fl-${crypto.randomUUID().slice(0, 8)}`,
        vehicleId,
        date,
        litres,
        amount,
        odo: odo || v.odo,
        note,
        paidBy,
        by: auth.user.fullName,
        reviewed: auth.user.role !== "driver",
      };
      db.fuel.unshift(log);
      return { log };
    }));

    if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
    return jsonOk(req, { ...res, message: "Diesel fill saved" }, 201);
  }

  if (action === "create_job") {
    const vehicleId = String(body.vehicleId || "");
    const type = String(body.type || "Other").trim();
    const desc = String(body.desc || "").trim();
    const garage = String(body.garage || "").trim();
    const estimate = body.estimate ? Number(body.estimate) : undefined;
    if (!vehicleId || !desc) return jsonErr(req, "Vehicle and problem details are required.");

    const res = (await mutateDb((db) => {
      const v = db.vehicles.find((x) => x.id === vehicleId);
      if (!v) return { error: "Vehicle not found", status: 404 };
      const job = {
        id: `job-${crypto.randomUUID().slice(0, 8)}`,
        vehicleId,
        type,
        desc,
        garage: garage || undefined,
        estimate,
        odo: v.odo,
        status: "Reported" as const,
        openedOn: today,
        by: auth.user.fullName,
      };
      db.jobs.unshift(job);
      return { job };
    }));

    if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
    return jsonOk(req, { ...res, message: "Maintenance job opened" }, 201);
  }

  // Staff-only actions below
  if (auth.user.role === "driver") {
    return jsonErr(req, "Forbidden: only transport staff can manage vehicles or drivers.", 403);
  }

  if (action === "add_vehicle") {
    const regNo = String(body.regNo || "").trim().toUpperCase();
    const type = (["Bus", "Tempo Traveller", "Van"].includes(body.type) ? body.type : "Bus") as
      | "Bus"
      | "Tempo Traveller"
      | "Van";
    const seatsPermitted = Number(body.seatsPermitted || 40);
    const attendant = String(body.attendant || "").trim();
    const gpsDeviceId = String(body.gpsDeviceId || "").trim();

    if (!regNo || seatsPermitted <= 0) return jsonErr(req, "Registration number and permitted seats are required.");

    const vehicle = (await mutateDb((db) => {
      const v = {
        id: `veh-${crypto.randomUUID().slice(0, 8)}`,
        schoolId: PREMIA_SCHOOL_ID,
        regNo,
        type,
        ownership: (body.ownership === "Hire" ? "Hire" : "Owned") as "Owned" | "Hire",
        seatsPermitted,
        driverId: body.driverId ? String(body.driverId) : null,
        attendant,
        attendantPhone: String(body.attendantPhone || ""),
        gpsDeviceId: gpsDeviceId || `8681230456${Math.floor(10000 + Math.random() * 89999)}`,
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
        inWorkshop: false,
      };
      db.vehicles.push(v);
      return v;
    }));

    return jsonOk(req, { vehicle, message: `Added ${vehicle.regNo}` }, 201);
  }

  if (action === "add_driver") {
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").trim();
    const licenceNo = String(body.licenceNo || "").trim();
    if (!name || !phone) return jsonErr(req, "Driver name and phone are required.");

    const driver = (await mutateDb((db) => {
      const d = {
        id: `drv-${crypto.randomUUID().slice(0, 8)}`,
        schoolId: PREMIA_SCHOOL_ID,
        name,
        phone,
        licenceNo,
        licenceExpiry: String(body.licenceExpiry || addDaysIST(today, 365)),
        badgeNo: String(body.badgeNo || ""),
        badgeExpiry: String(body.badgeExpiry || addDaysIST(today, 365)),
        policeVerified: (body.policeVerified === "Pending" ? "Pending" : "Done") as "Done" | "Pending",
        policeExpiry: String(body.policeExpiry || addDaysIST(today, 365)),
        medicalExpiry: String(body.medicalExpiry || addDaysIST(today, 365)),
      };
      db.drivers.push(d);
      return d;
    }));

    return jsonOk(req, { driver, message: `Added driver ${driver.name}` }, 201);
  }

  return jsonErr(req, "Invalid fleet action");
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "ops"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const today = todayIST();

  if (action === "toggle_workshop") {
    const vehicleId = String(body.vehicleId || "");
    const res = (await mutateDb((db) => {
      const v = db.vehicles.find((x) => x.id === vehicleId);
      if (!v) return null;
      v.inWorkshop = !v.inWorkshop;
      return v;
    }));
    if (!res) return jsonErr(req, "Vehicle not found", 404);
    return jsonOk(req, { vehicle: res });
  }

  if (action === "renew_expiry") {
    const targetKind = String(body.targetKind || "");
    const targetId = String(body.targetId || "");
    const field = String(body.field || "");
    const newDate = String(body.newDate || "");
    if (!targetId || !field || !newDate) return jsonErr(req, "targetId, field, and newDate are required");

    const res = (await mutateDb((db) => {
      if (targetKind === "vehicle") {
        const v = db.vehicles.find((x) => x.id === targetId);
        if (!v) return null;
        if (field in v) {
          (v as unknown as Record<string, unknown>)[field] = newDate;
        }
        return v;
      } else {
        const d = db.drivers.find((x) => x.id === targetId);
        if (!d) return null;
        if (field in d) {
          (d as unknown as Record<string, unknown>)[field] = newDate;
        }
        return d;
      }
    }));
    if (!res) return jsonErr(req, "Record not found", 404);
    return jsonOk(req, { message: "Renewal date updated" });
  }

  if (action === "update_job") {
    const jobId = String(body.jobId || "");
    const status = body.status as "Reported" | "In workshop" | "Closed";
    const cost = body.cost != null ? Number(body.cost) : undefined;
    const garage = typeof body.garage === "string" ? body.garage : undefined;

    const res = (await mutateDb((db) => {
      const job = db.jobs.find((j) => j.id === jobId);
      if (!job) return null;
      if (status) {
        job.status = status;
        if (status === "In workshop") {
          job.inOn = today;
          const v = db.vehicles.find((x) => x.id === job.vehicleId);
          if (v) v.inWorkshop = true;
        } else if (status === "Closed") {
          job.closedOn = today;
          const v = db.vehicles.find((x) => x.id === job.vehicleId);
          if (v) {
            v.inWorkshop = false;
            if (job.type === "Periodic service") {
              v.lastServiceKm = v.odo;
              v.lastServiceDate = today;
            }
          }
        }
      }
      if (cost != null && !Number.isNaN(cost)) job.cost = cost;
      if (garage !== undefined) job.garage = garage;
      return job;
    }));

    if (!res) return jsonErr(req, "Job not found", 404);
    return jsonOk(req, { job: res });
  }

  if (action === "review_fuel") {
    const fuelId = String(body.fuelId || "");
    (await mutateDb((db) => {
      const f = db.fuel.find((x) => x.id === fuelId);
      if (f) f.reviewed = true;
    }));
    return jsonOk(req, { message: "Fuel entry marked reviewed" });
  }

  return jsonErr(req, "Invalid fleet patch action");
}
