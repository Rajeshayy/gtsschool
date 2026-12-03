import { assignedBus } from "@/lib/transport/assignments";
import { randomUUID } from "node:crypto";
import { mutateDb, todayIST, type DbSchema } from "@/lib/db";
import { isAttendanceDate } from "@/lib/transport/attendance";
import { attendanceKinds, statuses, type AttendanceKind, type AttendancePerson, type AttendanceRow, type DailyAttendance } from "./model";

export const buckets = { driver: "driverAttendance", student: "studentAttendance", teacher: "teacherAttendance" } as const;
export type AttendanceScope = { schoolId: string; role: string };
export type AttendanceData = Pick<DbSchema, "students" | "drivers" | "routes" | "vehicles" | "teachers" | "trips" | "attendance" | "driverAttendance" | "studentAttendance" | "teacherAttendance">;
export const isKind = (kind: string): kind is AttendanceKind => attendanceKinds.some(value => value === kind);

export class AttendanceError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function attendanceRoster(db: AttendanceData, scope: AttendanceScope): AttendancePerson[] {
  const school = (record: { schoolId: string }) => record.schoolId === scope.schoolId;
  const routes = db.routes.filter(route => school(route) && route.active !== false);
  const vehicles = db.vehicles.filter(school);
  const routeById = new Map(routes.map(route => [route.id, route]));
  const vehicleById = new Map(vehicles.map(vehicle => [vehicle.id, vehicle]));
  return [
    ...db.drivers.filter(school).map(driver => {
      const vehicle = vehicleById.get(driver.vehicleId ?? "") ?? vehicles.find(item => item.driverId === driver.id);
      const route = routeById.get(driver.routeId ?? "") ?? routeById.get(vehicle?.routeId ?? "") ??
        routes.find(item => item.driverId === driver.id || (vehicle && item.vehicleId === vehicle.id));
      const bus = vehicle ?? (route && assignedBus(db, route));
      return { kind: "driver" as const, id: driver.id, code: driver.employeeId || driver.id, name: driver.name,
        routeId: route?.id, route: route?.name, bus: bus?.busNumber || bus?.regNo, active: driver.active !== false && driver.availabilityStatus !== "Inactive" };
    }),
    ...db.students.filter(school).flatMap(student => {
      const route = routeById.get(student.routeId ?? "");
      if (!route) return [];
      const vehicle = assignedBus(db, route);
      return [{ kind: "student" as const, id: student.id, code: student.studentCode || student.id, name: student.name,
        cls: student.cls, section: student.section, pickup: student.pickupLocation || student.stop, drop: student.dropStop,
        routeId: route.id, route: route.name, bus: vehicle?.busNumber || vehicle?.regNo, active: student.active }];
    }),
    ...db.teachers.filter(school).flatMap(teacher => {
      const route = routeById.get(teacher.routeId ?? "");
      if (!route) return [];
      const vehicle = assignedBus(db, route);
      if (!vehicle) return [];
      return [{ kind: "teacher" as const, id: teacher.id, code: teacher.teacherCode || teacher.id, name: teacher.fullName,
        routeId: route.id, route: route.name, bus: vehicle.busNumber || vehicle.regNo, active: teacher.active }];
    }),
  ].sort((a, b) => a.name.localeCompare(b.name));
}

export function dailyRecords(db: AttendanceData, kind: AttendanceKind): DailyAttendance[] {
  const records = new Map<string, DailyAttendance>();
  for (const entry of db.attendance ?? []) {
    if (entry.personType !== kind) continue;
    const key = entry.personId + "|" + entry.date;
    if ((records.get(key)?.updatedAt ?? "") > entry.updatedAt) continue;
    records.set(key, { id: entry.id, personId: entry.personId, date: entry.date, status: entry.status,
      remarks: entry.remarks ?? "", checkIn: "", checkOut: "", createdAt: entry.updatedAt, updatedAt: entry.updatedAt });
  }
  for (const entry of db[buckets[kind]]) {
    if (kind === "teacher" && !entry.transportRouteId) continue;
    records.set(entry.personId + "|" + entry.date, entry);
  }
  return [...records.values()];
}

const istTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function clock(value?: string | null) {
  if (!value) return "";
  if (/^\d{2}:\d{2}$/.test(value)) return value;
  return Number.isNaN(Date.parse(value)) ? "" : istTime.format(new Date(value));
}

export function queryAttendance(db: AttendanceData, scope: AttendanceScope, params: URLSearchParams) {
  const today = todayIST();
  const from = params.get("from") ?? today;
  const to = params.get("to") ?? today;
  if (!isAttendanceDate(from) || !isAttendanceDate(to) || from > to || to > today || Date.parse(to) - Date.parse(from) > 365 * 86400000) {
    throw new AttendanceError("Choose a valid range of up to 366 days ending today or earlier.");
  }
  const kind = params.get("kind") ?? "all";
  if (kind !== "all" && !isKind(kind)) throw new AttendanceError("Invalid attendance module.");

  const roster = attendanceRoster(db, scope).filter(person => kind === "all" || person.kind === kind);
  const query = (params.get("q") ?? "").trim().toLowerCase();
  const matches = (person: AttendancePerson) =>
    (!query || (person.name + " " + person.code).toLowerCase().includes(query)) &&
    (!params.get("personId") || params.get("personId") === person.id) &&
    (["cls", "section", "department"] as const).every(key => !params.get(key) || params.get(key) === person[key]);
  const people = roster.filter(matches);
  const rows: AttendanceRow[] = [];
  for (const type of attendanceKinds) {
    if (type === "student") continue;
    const index = new Map(people.filter(person => person.kind === type).map(person => [person.id, person]));
    if (!index.size) continue;
    for (const record of dailyRecords(db, type)) {
      const person = index.get(record.personId);
      if (person && record.date >= from && record.date <= to) {
        const recordedRoute = db.routes.find(route => route.id === record.transportRouteId && route.schoolId === scope.schoolId);
        rows.push({ ...record, person: recordedRoute ? { ...person, routeId: recordedRoute.id,
          route: recordedRoute.name, bus: record.transportBus || person.bus } : person });
      }
    }
  }
  if (kind === "all" || kind === "student") {
    const routes = new Map(db.routes.filter(route => route.schoolId === scope.schoolId).map(route => [route.id, route]));
    const vehicles = new Map(db.vehicles.filter(vehicle => vehicle.schoolId === scope.schoolId).map(vehicle => [vehicle.id, vehicle]));
    const students = new Map(people.filter(person => person.kind === "student").map(person => [person.id, person]));
    for (const trip of db.trips) {
      const route = routes.get(trip.routeId);
      const vehicle = vehicles.get(trip.vehicleId);
      if (!route || !vehicle || trip.status === "Cancelled" || trip.date < from || trip.date > to) continue;
      for (const [id, log] of Object.entries(trip.log)) {
        const person = students.get(id);
        if (!person) continue;
        const checkIn = clock(log.boardAt);
        const checkOut = clock(log.dropAt);
        if (!checkIn && !checkOut && !["boarded", "atschool", "dropped", "absent", "returned"].includes(log.status)) continue;
        rows.push({ id: trip.id + "|" + id, personId: id, date: trip.date, shift: trip.shift,
          person: { ...person, routeId: route.id, route: route.name, bus: vehicle.busNumber || vehicle.regNo, pickup: log.boardStop || person.pickup, drop: log.dropStop || person.drop },
          status: log.status === "absent" ? "Absent" : "Present", checkIn, checkOut,
          createdAt: log.boardAt || log.at || "", updatedAt: log.dropAt || log.at || log.boardAt || "", remarks: "" });
      }
    }
  }
  const bus = params.get("bus");
  const status = params.get("status");
  const routeId = params.get("routeId");
  const assignmentMatches = (person: AttendancePerson) => (!bus || person.bus === bus) && (!routeId || person.routeId === routeId);
  return { from, to, roster, people: people.filter(assignmentMatches), rows: rows
    .filter(row => (!status || row.status === status) && assignmentMatches(row.person))
    .sort((a, b) => b.date.localeCompare(a.date) || a.person.name.localeCompare(b.person.name) || (a.shift ?? "").localeCompare(b.shift ?? "")) };
}

export function buildAttendanceSave(scope: AttendanceScope, kind: AttendanceKind, input: Record<string, unknown>) {
  if (kind === "student") throw new AttendanceError("Student transport attendance is recorded on bus trips.", 403);
  const { date, status, personIds, checkIn = "", checkOut = "", remarks = "" } = input;
  if (typeof date !== "string" || !isAttendanceDate(date) || date > todayIST()) throw new AttendanceError("Choose a valid attendance date.");
  if (!statuses.some(value => value === status)) throw new AttendanceError("Choose a valid attendance status.");
  if (!Array.isArray(personIds) || !personIds.length || personIds.length > 1000 ||
      !personIds.every(id => typeof id === "string" && id.length > 0)) throw new AttendanceError("Select one or more people.");
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (typeof checkIn !== "string" || typeof checkOut !== "string" || (checkIn && !time.test(checkIn)) ||
      (checkOut && !time.test(checkOut)) || (checkIn && checkOut && checkOut < checkIn)) {
    throw new AttendanceError("Enter valid times. Check-out must follow check-in.");
  }
  if (typeof remarks !== "string" || remarks.length > 500) throw new AttendanceError("Remarks must be 500 characters or fewer.");
  return (db: AttendanceData) => {
    const roster = new Map(attendanceRoster(db, scope).filter(person => person.kind === kind && person.active).map(person => [person.id, person]));
    const ids = [...new Set<string>(personIds)];
    if (ids.some(id => !roster.has(id))) throw new AttendanceError("One or more people were not found.", 404);
    const existing = new Map(dailyRecords(db, kind).filter(entry => entry.date === date).map(entry => [entry.personId, entry]));
    const now = new Date().toISOString();
    const updates = ids.map(personId => {
      const prior = existing.get(personId);
      const member = roster.get(personId)!;
      return { id: prior?.id ?? randomUUID(), personId, date, transportRouteId: prior?.transportRouteId ?? member.routeId,
        transportBus: prior?.transportBus ?? member.bus, status: status as DailyAttendance["status"], checkIn, checkOut,
        remarks: remarks.trim(), createdAt: prior?.createdAt ?? now, updatedAt: now };
    });
    const updatedIds = new Set(ids);
    db[buckets[kind]] = db[buckets[kind]].filter(entry => (kind === "teacher" && !entry.transportRouteId) || entry.date !== date || !updatedIds.has(entry.personId)).concat(updates);
    return updates;
  };
}

export function buildAttendanceDelete(scope: AttendanceScope, kind: AttendanceKind, id: string) {
  if (kind === "student") throw new AttendanceError("Student transport attendance is recorded on bus trips.", 403);
  return (db: AttendanceData) => {
    const entry = dailyRecords(db, kind).find(row => row.id === id);
    if (!entry || !attendanceRoster(db, scope).some(person => person.kind === kind && person.id === entry.personId)) {
      throw new AttendanceError("Attendance record not found.", 404);
    }
    db[buckets[kind]] = db[buckets[kind]].filter(row => (kind === "teacher" && !row.transportRouteId) || row.personId !== entry.personId || row.date !== entry.date);
    db.attendance = db.attendance?.filter(row => row.personType !== kind || row.personId !== entry.personId || row.date !== entry.date);
  };
}

export async function saveAttendance(scope: AttendanceScope, kind: AttendanceKind, input: Record<string, unknown>) {
  return (await mutateDb(buildAttendanceSave(scope, kind, input)));
}

export async function deleteAttendance(scope: AttendanceScope, kind: AttendanceKind, id: string) {
  (await mutateDb(buildAttendanceDelete(scope, kind, id)));
}
