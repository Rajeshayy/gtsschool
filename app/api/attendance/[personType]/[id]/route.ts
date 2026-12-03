import { readAttendanceWorkspace, withAttendanceStorageErrors } from "@/lib/db/attendance-workspace";
import { NextResponse, type NextRequest } from "next/server";
import { requireRole, jsonErr } from "@/lib/auth/session";
import { todayIST } from "@/lib/db";
import { ATTENDANCE_PERSON_TYPES, attendanceHistory, isAttendanceDate, type AttendancePersonType } from "@/lib/transport/attendance";
import { personDays } from "@/lib/attendance/model";
import { attendanceRoster, dailyRecords, queryAttendance } from "@/lib/attendance/store";

async function GETHandler(req: NextRequest, context: { params: Promise<{ personType: string; id: string }> }) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  const { personType, id } = await context.params;
  if (!ATTENDANCE_PERSON_TYPES.includes(personType as AttendancePersonType)) return jsonErr(req, "Invalid person type.");
  const kind = personType as AttendancePersonType;
  const today = todayIST();
  const from = req.nextUrl.searchParams.get("from") || `${today.slice(0, 7)}-01`;
  const to = req.nextUrl.searchParams.get("to") || today;
  if (!isAttendanceDate(from) || !isAttendanceDate(to) || from > to || to > today || Date.parse(to) - Date.parse(from) > 365 * 86400000) {
    return jsonErr(req, "Choose a valid date range of up to 366 days ending today or earlier.");
  }
  const db = await readAttendanceWorkspace(auth.user);
  const scope = auth.user;
  const entry = attendanceRoster(db, scope).find(person => person.kind === kind && person.id === id);
  if (!entry) return jsonErr(req, "Person not found.", 404);
  const person = { personType: kind, personId: id, code: entry.code, personName: entry.name,
    departmentOrClass: entry.cls ? `Class ${entry.cls}` : "Transport", active: entry.active };
  const transportStudent = kind === "student";
  const records = transportStudent ? personDays(queryAttendance(db, scope, new URLSearchParams({ kind, personId: id, from, to })).rows) : dailyRecords(db, kind);
  const legacy = new Map((db.attendance ?? []).filter(row => row.personId === id && row.personType === kind).map(row => [row.id, row]));
  const history = attendanceHistory({ ...db, attendance: records.filter(row => row.personId === id).map(row => ({
    ...row, personType: kind, personName: entry.name, departmentOrClass: person.departmentOrClass,
    recordedBy: legacy.get(row.id)?.updatedAt === row.updatedAt ? legacy.get(row.id)?.recordedBy ?? "" : "",
  })) }, kind, id, from, to);
  const routes = new Map(db.routes.filter(route => route.schoolId === scope.schoolId).map(route => [route.id, route.name]));
  const vehicles = new Map(db.vehicles.filter(vehicle => vehicle.schoolId === scope.schoolId).map(vehicle => [vehicle.id, vehicle.regNo]));
  const trips = db.trips
    .filter(trip => routes.has(trip.routeId) && vehicles.has(trip.vehicleId) && trip.date >= from && trip.date <= to &&
      (kind === "driver" ? trip.driverId === id : Boolean(trip.log[id])))
    .map(trip => {
      const log = kind === "student" ? trip.log[id] : undefined;
      return { id: trip.id, date: trip.date, shift: trip.shift, routeName: routes.get(trip.routeId),
        vehicle: vehicles.get(trip.vehicleId),
        status: log?.status || trip.status || (trip.endedAt ? "Completed" : trip.startedAt ? "In Progress" : "Scheduled"),
        startAt: log?.boardAt || (kind === "driver" ? trip.startedAt : null), endAt: log?.dropAt || (kind === "driver" ? trip.endedAt : null),
        pickup: log?.boardStop || null, drop: log?.dropStop || null };
    }).sort((a, b) => b.date.localeCompare(a.date) || a.shift.localeCompare(b.shift));
  return NextResponse.json({ success: true, person, from, to, ...history, trips }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = withAttendanceStorageErrors(GETHandler);
