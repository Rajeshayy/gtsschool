import "server-only";
import type { NextRequest } from "next/server";
import { jsonErr } from "@/lib/auth/session";
import type { DbSchema } from "./types";
import { mutateDb, readDb } from "./index";
import { queryRuntimeAccount } from "@/lib/supabase/runtime-postgres";
import { AttendanceError } from "@/lib/attendance/store";
import {
  decodeStudentWorkspace, usesPostgresData, type StudentActor, type StudentWorkspace,
  type StudentWorkspacePayload, type WorkspaceRow,
} from "./student-workspace";

type State = StudentWorkspace & Pick<DbSchema,
  "teachers" | "trips" | "attendance" | "driverAttendance" | "studentAttendance" | "teacherAttendance">;
type Payload = {
  version: string; student: StudentWorkspacePayload; teachers: WorkspaceRow[]; trips: WorkspaceRow[];
  logs: WorkspaceRow[]; driverAttendance: WorkspaceRow[]; teacherAttendance: WorkspaceRow[]; legacy: WorkspaceRow[];
};
const iso = (value: unknown) => value ? new Date(String(value)).toISOString() : "";

function decode(payload: Payload): State {
  const daily = (rows: WorkspaceRow[]) => rows.map(row => ({
    ...row.details, id: row.id, personId: String(row.person_id), date: String(row.service_date),
    status: row.status as DbSchema["driverAttendance"][number]["status"],
    transportRouteId: row.route_id as string | undefined, transportBus: row.details.transportBus as string | undefined,
    checkIn: String(row.check_in ?? "").slice(0, 5), checkOut: String(row.check_out ?? "").slice(0, 5),
    remarks: String(row.details.remarks ?? ""), createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
  }));
  return {
    ...decodeStudentWorkspace(payload.student),
    teachers: payload.teachers.map(row => ({
      ...row.details, id: row.id, schoolId: row.school_id, fullName: String(row.name),
      teacherCode: String(row.employee_id), active: row.active === true, routeId: row.route_id as string | null,
    })),
    driverAttendance: daily(payload.driverAttendance), teacherAttendance: daily(payload.teacherAttendance),
    studentAttendance: [],
    attendance: payload.legacy.map(row => ({
      ...row.details, id: row.id, personId: String(row.source_person_id), date: String(row.service_date),
      personType: row.person_type as "driver" | "student", personName: String(row.details.personName ?? ""),
      departmentOrClass: String(row.details.departmentOrClass ?? ""),
      recordedBy: String(row.details.recordedBy ?? ""), remarks: String(row.details.remarks ?? ""),
      status: row.status as DbSchema["driverAttendance"][number]["status"], updatedAt: iso(row.updated_at),
    })),
    trips: payload.trips.map(row => ({
      ...row.details, id: row.id, date: String(row.service_date), routeId: String(row.route_id),
      vehicleId: String(row.vehicle_id), driverId: row.driver_id as string | null,
      shift: row.shift as "AM" | "PM" | "Special", status: row.status as DbSchema["trips"][number]["status"],
      startedAt: row.started_at ? iso(row.started_at) : null, endedAt: row.ended_at ? iso(row.ended_at) : null,
      actualArrivalTime: row.actual_arrival_time as string | null,
      log: Object.fromEntries(payload.logs.filter(log => log.trip_id === row.id).map(log => [String(log.student_id), {
        ...log.details, status: log.status as "boarded" | "atschool" | "dropped" | "absent" | "returned",
        ...(log.boarded_at ? { boardAt: iso(log.boarded_at) } : {}),
        ...(log.dropped_at ? { dropAt: iso(log.dropped_at) } : {}),
        ...(log.recorded_at ? { at: iso(log.recorded_at) } : {}),
      }])),
    })),
  };
}

async function load(actor: StudentActor) {
  try {
    const result = await queryRuntimeAccount<{ payload: Payload }>("attendanceRead", [actor.id, actor.schoolId]);
    return result.rows[0].payload;
  } catch { throw new AttendanceError("Attendance could not be loaded.", 503); }
}

export async function readAttendanceWorkspace(actor: StudentActor): Promise<State> {
  if (!usesPostgresData()) return (await readDb());
  return decode(await load(actor));
}

export async function mutateAttendanceWorkspace<T>(
  actor: StudentActor, mutate: (state: State) => T,
): Promise<T> {
  if (!usesPostgresData()) return (await mutateDb(mutate));
  const payload = await load(actor);
  const state = decode(payload);
  const before = structuredClone(state);
  const result = mutate(state);
  const diff = <Entry extends { id: string }>(old: Entry[], current: Entry[]) => ({
    changed: current.filter(row => JSON.stringify(old.find(prior => prior.id === row.id)) !== JSON.stringify(row)),
    removed: old.filter(row => !current.some(item => item.id === row.id)).map(row => row.id),
  });
  try {
    await queryRuntimeAccount("attendanceWrite", [actor.id, actor.schoolId, payload.version, JSON.stringify({
      teachers: diff(before.teachers, state.teachers),
      driver: diff(before.driverAttendance, state.driverAttendance),
      teacher: diff(before.teacherAttendance, state.teacherAttendance),
      legacyRemoved: (before.attendance ?? []).filter(row => !(state.attendance ?? []).some(current => current.id === row.id)).map(row => row.id),
    })]);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "40001" || code === "23505") throw new AttendanceError("Attendance changed. Refresh and try again.", 409);
    if (code === "42501") throw new AttendanceError("Attendance access denied.", 403);
    if (code === "23503") throw new AttendanceError("A verified school transport assignment is required for that date.", 409);
    throw new AttendanceError("Attendance could not be saved.", 503);
  }
  return result;
}

export function withAttendanceStorageErrors<Arguments extends [NextRequest, ...unknown[]]>(
  handler: (...args: Arguments) => Promise<Response>,
) {
  return async (...args: Arguments): Promise<Response> => {
    try { return await handler(...args); }
    catch (error) {
      if (error instanceof AttendanceError) return jsonErr(args[0], error.message, error.status);
      throw error;
    }
  };
}
