import { readPortalDatabase, savePortalDatabase } from "../supabase/portal-database";
import crypto from "node:crypto";
import { PREMIA_SCHOOL_ID, todayIST } from "./constants";
import { normalizeStudentRoutes } from "./student-routes";
import { captureOperationsChanges, initializeOperationsHistory } from "../transport/operations-history";
import type {
  ActivityRecord,
  AlertRecord,
  DbSchema,
  DriverAvailabilityStatus,
  DriverRecord,
  NotificationRecord,
  Role,
  TripRecord,
  TripStatus,
  UserRecord,
  VehicleOperationalStatus,
  VehicleRecord,
} from "./types";
import type { PdRow } from "../report";

export * from "./types";
export * from "./constants";

export async function readDb(): Promise<DbSchema> {
  const { document } = await readPortalDatabase();
  normalizeStudentRoutes(document);
  initializeOperationsHistory(document);
  return document;
}

export async function mutateDb<T>(fn: (db: DbSchema) => T): Promise<T> {
  const { document: db, revision } = await readPortalDatabase();
  normalizeStudentRoutes(db);
  initializeOperationsHistory(db);
  const previousStudents = db.students.map(student => ({ ...student }));
  const result = fn(db);
  if (result && typeof (result as { then?: unknown }).then === "function") throw new Error("Database mutation callbacks must be synchronous.");
  captureOperationsChanges(db, previousStudents);
  await savePortalDatabase(db, revision);
  return result;
}

export function pushActivity(
  db: Pick<DbSchema, "activities">,
  item: Omit<ActivityRecord, "id" | "createdAt">
): void {
  if (!Array.isArray(db.activities)) db.activities = [];
  db.activities.unshift({
    id: `act-${crypto.randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
    ...item,
  });
  if (db.activities.length > 50) db.activities = db.activities.slice(0, 50);
}

export function pushNotification(
  db: DbSchema,
  item: Omit<NotificationRecord, "id" | "createdAt" | "read">
): void {
  if (!Array.isArray(db.notifications)) db.notifications = [];
  db.notifications.unshift({
    id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
    read: false,
    createdAt: new Date().toISOString(),
    ...item,
  });
  if (db.notifications.length > 50) db.notifications = db.notifications.slice(0, 50);
}

export async function listUsers(): Promise<UserRecord[]> {
  return (await readDb()).users;
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
  const norm = email.toLowerCase().trim();
  const db = (await readDb());
  return db.users.find((u) => u.email.toLowerCase() === norm) || null;
}

export async function getUserById(id: string): Promise<UserRecord | null> {
  const db = (await readDb());
  return db.users.find((u) => u.id === id) || null;
}

export async function createUser(data: {
  fullName: string;
  email: string;
  passwordHash: string;
  role: Role;
  schoolId?: string;
  phone?: string | null;
  vehicleId?: string | null;
  active?: boolean;
}): Promise<UserRecord> {
  return (await mutateDb((db) => {
    const now = new Date().toISOString();
    const user: UserRecord = {
      id: crypto.randomUUID(),
      fullName: data.fullName.trim(),
      email: data.email.toLowerCase().trim(),
      passwordHash: data.passwordHash,
      role: data.role,
      schoolId: data.schoolId || PREMIA_SCHOOL_ID,
      phone: data.phone ?? null,
      vehicleId: data.vehicleId ?? null,
      active: data.active ?? true,
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(user);
    pushActivity(db, {
      type: user.role === "parent" ? "parent_added" : "user_registered",
      title: `New ${user.role} account`,
      description: `${user.fullName} (${user.email}) registered as ${user.role}`,
      actor: user.fullName,
    });
    pushNotification(db, {
      category: "registration",
      title: "New user registration",
      message: `${user.fullName} (${user.email}) joined with role ${user.role}.`,
    });
    return user;
  }));
}

export async function updateUser(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null> {
  return (await mutateDb((db) => {
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;

    const now = new Date().toISOString();
    const current = db.users[idx];
    const updated: UserRecord = {
      ...current,
      ...updates,
      id: current.id,
      updatedAt: now,
    };

    db.users[idx] = updated;
    return updated;
  }));
}

export async function getProfilesForSchool(schoolId: string = PREMIA_SCHOOL_ID) {
  const db = (await readDb());
  return db.users
    .filter((u) => u.schoolId === schoolId)
    .map((u) => ({
      id: u.id,
      full_name: u.fullName,
      phone: u.phone,
      role: u.role,
      active: u.active,
      school_id: u.schoolId,
    }));
}

export async function getPickupDropData(date?: string, shift?: "AM" | "PM", db?: DbSchema): Promise<PdRow[]> {
  db ??= await readDb();
  const targetDate = date || todayIST();
  const targetShift = shift;

  // Build live pickup/drop rows from trips, routes, students, and leaves
  const liveRows: PdRow[] = [];
  const shiftsToCheck: ("AM" | "PM")[] = targetShift ? [targetShift] : ["AM", "PM"];

  for (const sh of shiftsToCheck) {
    for (const route of db.routes) {
      const trip = db.trips.find((t) => t.date === targetDate && t.routeId === route.id && t.shift === sh);
      const vehicle = db.vehicles.find((v) => v.id === (trip?.vehicleId || route.vehicleId));
      const routeStudents = db.students.filter((s) => s.active && s.routeId === route.id);

      for (const st of routeStudents) {
        const stopIdx = route.stops.findIndex((x) => x.name === st.stop);
        const stopObj = stopIdx >= 0 ? route.stops[stopIdx] : null;
        const entry = trip?.log?.[st.id];
        const leave = db.leaves.find(
          (l) =>
            !l.cancelled &&
            l.studentId === st.id &&
            l.fromDate <= targetDate &&
            l.toDate >= targetDate &&
            (l.trips === "both" || l.trips === sh)
        );

        let status = "scheduled";
        if (entry?.status === "absent") status = "absent";
        else if (entry?.status === "returned") status = "returned_to_school";
        else if (entry?.dropAt) status = sh === "AM" ? "reached_school" : "dropped";
        else if (entry?.boardAt && trip?.endedAt) status = "not_tapped_out";
        else if (entry?.boardAt) status = "on_bus";
        else if (leave) status = leave.kind === "absent" ? "informed_absent" : leave.kind === "parent_pickup" ? "informed_parent_pickup" : "informed_parent_drop";
        else if (trip?.endedAt) status = "not_marked";
        else if (trip?.startedAt) status = "waiting";

        let rideMin: number | null = null;
        if (entry?.boardAt && entry?.dropAt) {
          rideMin = Math.max(0, Math.round((new Date(entry.dropAt).getTime() - new Date(entry.boardAt).getTime()) / 60000));
        }

        const planned = sh === "AM" ? stopObj?.time ?? null : stopObj?.pmTime ?? null;
        let lateMin: number | null = null;
        if (entry?.boardAt && planned) {
          const [ph, pm] = planned.split(":").map(Number);
          const boardIST = new Date(new Date(entry.boardAt).getTime() + 330 * 60000);
          const bh = boardIST.getUTCHours();
          const bm = boardIST.getUTCMinutes();
          lateMin = Math.max(0, bh * 60 + bm - (ph * 60 + pm));
        }

        liveRows.push({
          trip_date: targetDate,
          shift: sh,
          trip_id: trip?.id || `sched_${targetDate}_${route.id}_${sh}`,
          trip_status: trip ? (trip.endedAt ? "ended" : "running") : "scheduled",
          started_at: trip?.startedAt ?? null,
          ended_at: trip?.endedAt ?? null,
          route_id: route.id,
          route_no: route.routeNo,
          route_name: route.name,
          reg_no: vehicle?.regNo || "Unassigned",
          student_id: st.id,
          student_name: st.name,
          class: st.cls,
          section: null,
          stop_name: st.stop || null,
          stop_seq: stopIdx >= 0 ? stopIdx + 1 : 99,
          planned_time: planned ? `${planned}:00` : null,
          board_at: entry?.boardAt ?? null,
          board_source: entry?.boardAt ? (entry.rfid ? "nfc" : "manual") : null,
          drop_at: entry?.dropAt ?? null,
          drop_source: entry?.dropAt ? (entry.rfidOut ? "nfc" : "manual") : null,
          absent: entry?.status === "absent" || !!leave,
          returned: entry?.status === "returned",
          otp_ok: entry?.otpOk ?? null,
          leave_kind: leave?.kind ?? null,
          ride_min: rideMin,
          late_min: lateMin,
          status,
        });
      }
    }
  }

  return liveRows;
}

export async function getAlertsData(): Promise<AlertRecord[]> {
  return (await readDb()).alerts;
}

export function isDriverLicenseExpired(licenceExpiry?: string | null): boolean {
  if (!licenceExpiry) return false;
  return licenceExpiry < todayIST();
}

export function resolveVehicleStatus(v: VehicleRecord): VehicleOperationalStatus {
  if (v.status && ["Active", "In Service", "Maintenance", "Inactive"].includes(v.status)) {
    return v.status;
  }
  if (v.inWorkshop) return "Maintenance";
  if (v.active === false) return "Inactive";
  return "Active";
}

export function resolveTripStatus(t: TripRecord): TripStatus {
  if (
    t.status &&
    ["Scheduled", "Boarding", "Started", "In Progress", "Delayed", "Completed", "Cancelled"].includes(t.status)
  ) {
    return t.status;
  }
  if (t.endedAt) return "Completed";
  if (t.startedAt) return "In Progress";
  return "Scheduled";
}

export function isTripActiveNow(t: TripRecord): boolean {
  const st = resolveTripStatus(t);
  return ["Boarding", "Started", "In Progress", "Delayed"].includes(st);
}

export function resolveDriverStatus(d: DriverRecord, db: DbSchema): DriverAvailabilityStatus {
  if (d.active === false || d.availabilityStatus === "Inactive") return "Inactive";
  if (d.availabilityStatus === "Off Duty") return "Off Duty";
  const today = todayIST();
  const hasRunningTrip = db.trips.some(
    (t) => t.date === today && t.driverId === d.id && isTripActiveNow(t)
  );
  if (hasRunningTrip) return "On Trip";
  return d.availabilityStatus || "Available";
}
