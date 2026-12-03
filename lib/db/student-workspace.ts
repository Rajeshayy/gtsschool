import "server-only";
import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { jsonErr } from "@/lib/auth/session";
import type { DbSchema, StudentRecord, UserRecord } from "./types";
import { todayIST } from "./constants";
import { mutateDb, readDb } from "./index";
import { queryRuntimeAccount } from "@/lib/supabase/runtime-postgres";
import { captureStudentOperationsChanges, type OperationsHistory } from "@/lib/transport/operations-history";

export type StudentActor = Pick<UserRecord, "id" | "schoolId" | "role" | "fullName">;
type Actor = StudentActor;
export type StudentWorkspace = Pick<DbSchema, "students" | "routes" | "vehicles" | "drivers" | "activities" | "operationsHistory"> & {
  users: Omit<UserRecord, "passwordHash">[];
};
export type WorkspaceRow = Record<string, unknown> & {
  id: string; school_id: string; details: Record<string, unknown>; source_classification: string;
};
type Row = WorkspaceRow;
export type StudentWorkspacePayload = {
  version: string; students: Row[]; routes: Row[]; vehicles: Row[]; drivers: Row[];
  users: Row[]; stops: Row[]; pickups: Row[]; assignments: Row[];
  states: Row[]; events: Row[]; periods: Row[]; settings: Row[];
};
type Payload = StudentWorkspacePayload;
type Command = "add" | "admin_edit" | "transport_edit" | "location" | "bulk" | "delete";

export function usesPostgresData() {
  const selected = process.env.PREMIA_DATA_STORE === "postgres";
  if (selected && process.env.PREMIA_ACCOUNT_STORE !== "postgres") {
    throw new StudentPersistenceError("PostgreSQL data requires PostgreSQL account verification.", 503);
  }
  return selected;
}

class StudentPersistenceError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function decodeStudent(row: Row): StudentRecord {
  return {
    ...row.details, id: row.id, schoolId: row.school_id, name: String(row.name),
    studentCode: row.admission_number as string | undefined, cls: String(row.class_name ?? ""),
    section: row.section as string | undefined, routeId: row.route_id as string | null,
    parentUserId: row.parent_user_id as string | null,
    stop: String(row.details.stop ?? ""), address: String(row.details.address ?? ""),
    parentName: String(row.details.parentName ?? ""), parentPhone: String(row.details.parentPhone ?? ""),
    rfid: String(row.details.rfid ?? ""), rfidStatus: row.details.rfidStatus as StudentRecord["rfidStatus"] || "Blocked",
    lat: row.details.lat as number | null ?? null, lng: row.details.lng as number | null ?? null,
    consentRecorded: row.details.consentRecorded === true, active: row.active === true,
  };
}

export function decodeStudentWorkspace(payload: Payload): StudentWorkspace {
  const assignments = payload.assignments;
  const routes = payload.routes.map(row => {
    const assignment = assignments.find(item => item.route_id === row.id);
    return {
      ...row.details, id: row.id, schoolId: row.school_id, name: String(row.name),
      routeNo: Number(row.route_no), routeCode: row.route_code as string | undefined,
      geometry: row.geometry as DbSchema["routes"][number]["geometry"],
      vehicleId: assignment?.vehicle_id as string | null ?? null,
      driverId: assignment?.driver_id as string | null ?? null,
      additionalPassengers: Number(row.details.additionalPassengers ?? 0), active: row.active === true,
      stops: payload.stops.filter(stop => stop.route_id === row.id).map(stop => ({
        id: stop.id, name: String(stop.name), time: String(stop.pickup_time ?? "").slice(0, 5),
        pmTime: String(stop.drop_time ?? "").slice(0, 5), lat: stop.latitude as number,
        lng: stop.longitude as number, coordinatesVerified: stop.coordinates_verified === true,
      })),
      pickupPoints: payload.pickups.filter(point => point.route_id === row.id).map(point => ({
        id: point.id, name: String(point.name), position: Number(point.schematic_position),
      })),
    };
  });
  const vehicles = payload.vehicles.map(row => ({
    ...row.details, id: row.id, schoolId: row.school_id, regNo: row.registration,
    busNumber: row.bus_number, active: row.active,
    routeId: assignments.find(item => item.vehicle_id === row.id)?.route_id ?? null,
    driverId: assignments.find(item => item.vehicle_id === row.id)?.driver_id ?? null,
  })) as DbSchema["vehicles"];
  const drivers = payload.drivers.map(row => ({
    ...row.details, id: row.id, schoolId: row.school_id, name: row.name, active: row.active,
    userId: row.user_id, employeeId: row.employee_id,
  })) as DbSchema["drivers"];
  const users = payload.users.map(row => ({
    id: row.id, schoolId: row.school_id, fullName: String(row.full_name), email: String(row.email),
    role: row.role as UserRecord["role"], active: row.active === true, phone: row.details.phone as string | null,
    createdAt: String(row.created_at ?? ""), updatedAt: String(row.updated_at ?? ""),
  }));
  const history: OperationsHistory = {
    since: String(payload.settings[0]?.details.transport_history_since ?? payload.states[0]?.service_date ?? todayIST()),
    students: {}, assignments: {},
  };
  const timeline = (id: string) => history.students[id] ??= { states: [], events: [], periods: [] };
  for (const row of payload.states) timeline(String(row.student_id)).states.push({
    date: String(row.service_date),
    state: Object.hasOwn(row.details, "usingTransport") ? {
      routeId: row.route_id as string | null, usingTransport: row.details.usingTransport === true,
      pickup: String(row.details.pickup ?? ""), drop: String(row.details.drop ?? ""),
    } : null,
  });
  for (const row of payload.events) timeline(String(row.student_id)).events.push({
    date: String(row.service_date), kind: row.details.kind as "Joined" | "Left",
    state: { routeId: row.route_id as string | null, usingTransport: row.details.usingTransport === true,
      pickup: String(row.details.pickup ?? ""), drop: String(row.details.drop ?? "") },
  });
  for (const row of payload.periods) timeline(String(row.student_id)).periods.push({
    start: String(row.from_date), end: row.to_date as string | null, routeId: row.route_id as string | null,
  });
  for (const row of payload.students.filter(item => item.details.registryArchived === true)) {
    timeline(row.id).archived = row.details.archivedSource as StudentRecord ?? decodeStudent(row);
  }
  return {
    students: payload.students.filter(row => row.details.registryArchived !== true).map(decodeStudent),
    routes, vehicles, drivers, users, activities: [], operationsHistory: history,
  };
}

async function load(actor: Actor) {
  try {
    const result = await queryRuntimeAccount<{ payload: Payload }>("studentRead", [actor.id, actor.schoolId]);
    if (!result.rows[0]) throw new Error("Missing workspace.");
    return result.rows[0].payload;
  } catch {
    throw new StudentPersistenceError("Student records could not be loaded.", 503);
  }
}

export async function readStudentWorkspace(actor: Actor): Promise<StudentWorkspace> {
  if (!usesPostgresData()) return (await readDb());
  return decodeStudentWorkspace(await load(actor));
}

export async function mutateStudentWorkspace<T>(
  actor: Actor, command: Command, mutate: (state: StudentWorkspace) => T,
): Promise<T> {
  if (!usesPostgresData()) return (await mutateDb(mutate));
  const payload = await load(actor);
  const state = decodeStudentWorkspace(payload);
  const before = structuredClone(state);
  const result = mutate(state);
  if (result === null || result && typeof result === "object" && "error" in result) return result;
  captureStudentOperationsChanges(state, before.students);
  const changes = [...new Set([...before.students.map(student => student.id), ...state.students.map(student => student.id)])]
    .flatMap(id => {
      const previous = before.students.find(student => student.id === id);
      const current = state.students.find(student => student.id === id);
      return JSON.stringify(previous) === JSON.stringify(current) ? [] :
        [{ id, student: current ?? null, ...(current ? {} : { archived: previous }) }];
    });
  const history = state.operationsHistory!;
  const histories = changes.map(change => {
    const value = history.students[change.id];
    return {
      studentId: change.id,
      states: value.states.map(entry => ({
        id: payload.states.find(row => row.student_id === change.id && row.service_date === entry.date)?.id ?? randomUUID(),
        ...entry,
      })),
      events: value.events.map((entry, index) => ({
        id: payload.events.filter(row => row.student_id === change.id)[index]?.id ?? randomUUID(), ...entry, ordinal: index,
      })),
    };
  });
  try {
    await queryRuntimeAccount("studentWrite", [actor.id, actor.schoolId, payload.version, command,
      JSON.stringify({ changes, histories, activities: state.activities })]);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "40001" || code === "23505") {
      throw new StudentPersistenceError("Student records changed or a Student ID already exists. Refresh and try again.", 409);
    }
    if (code === "42501") throw new StudentPersistenceError("Access denied.", 403);
    if (code === "23503") throw new StudentPersistenceError("A related school record is missing.", 409);
    throw new StudentPersistenceError("Student changes could not be saved.", 503);
  }
  return result;
}

export function withStudentStorageErrors<Arguments extends [NextRequest, ...unknown[]]>(
  handler: (...args: Arguments) => Promise<Response>,
) {
  return async (...args: Arguments): Promise<Response> => {
    try {
      const response = await handler(...args);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
    catch (error) {
      if (error instanceof StudentPersistenceError) return jsonErr(args[0], error.message, error.status);
      throw error;
    }
  };
}
