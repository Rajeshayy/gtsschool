import { todayIST } from "../db/constants";
import type { DbSchema, StudentRecord } from "../db/types";

export const OPERATIONS_CALENDAR_PATH = "/transport/calendar";
export const MONTHLY_REPORTS_PATH = "/admin/monthly-transport-reports";
export const OPERATIONS_ROLES = ["admin", "transport_admin"] as const;

interface StudentState {
  routeId: string | null;
  usingTransport: boolean;
  pickup: string;
  drop: string;
}

export interface HistoricalPeriod {
  start: string;
  end: string | null;
  routeId: string | null;
}

interface StudentTimeline {
  states: ({ date: string; state: StudentState | null })[];
  events: ({ date: string; kind: "Joined" | "Left"; state: StudentState })[];
  periods: HistoricalPeriod[];
  archived?: StudentRecord;
}

export interface Assignment {
  routeId: string;
  routeName: string;
  vehicleId: string | null;
  vehicleRegNo: string | null;
  vehicleType: string | null;
  ownership: string | null;
  seats: number | null;
  driverId: string | null;
  driverName: string | null;
}

export interface OperationsHistory {
  since: string;
  students: Record<string, StudentTimeline>;
  assignments: Record<string, { date: string; assignment: Assignment }[]>;
}

export function isOperationsDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function studentState(student: StudentRecord): StudentState {
  return {
    routeId: student.routeId, usingTransport: student.active && !!student.routeId,
    pickup: student.pickupLocation || student.stop || "", drop: student.dropStop || student.pickupLocation || student.stop || "",
  };
}

export function assignmentFor(db: DbSchema, routeId: string, vehicleId: string | null, driverId: string | null): Assignment {
  const route = db.routes.find(item => item.id === routeId);
  const vehicle = db.vehicles.find(item => item.id === vehicleId && item.schoolId === route?.schoolId);
  const driver = db.drivers.find(item => item.id === driverId && item.schoolId === route?.schoolId);
  return {
    routeId, routeName: route?.name ?? routeId, vehicleId, vehicleRegNo: vehicle?.regNo ?? null,
    vehicleType: vehicle?.type ?? null, ownership: vehicle?.ownership ?? null, seats: vehicle?.seatsPermitted ?? null,
    driverId, driverName: driver?.name ?? null,
  };
}

function captureAssignments(db: DbSchema, history: OperationsHistory, date: string) {
  for (const route of db.routes) {
    const driverId = route.driverId || db.vehicles.find(vehicle => vehicle.id === route.vehicleId)?.driverId || null;
    const timeline = history.assignments[route.id] ??= [];
    const assignment = assignmentFor(db, route.id, route.vehicleId, driverId);
    if (JSON.stringify(timeline.at(-1)?.assignment) === JSON.stringify(assignment)) continue;
    if (timeline.at(-1)?.date === date) timeline[timeline.length - 1] = { date, assignment };
    else timeline.push({ date, assignment });
  }
}

export function initializeOperationsHistory(db: DbSchema, date = todayIST()) {
  if (db.operationsHistory) return;
  const history: OperationsHistory = { since: date, students: {}, assignments: {} };
  for (const student of db.students) {
    history.students[student.id] = { states: [{ date, state: studentState(student) }], events: [], periods: [] };
  }
  captureAssignments(db, history, date);
  db.operationsHistory = history;
}

export function captureOperationsChanges(db: DbSchema, previousStudents: StudentRecord[], date = todayIST()) {
  captureStudentOperationsChanges(db, previousStudents, date);
  captureAssignments(db, db.operationsHistory!, date);
}

export function captureStudentOperationsChanges(
  db: Pick<DbSchema, "students" | "operationsHistory">,
  previousStudents: StudentRecord[], date = todayIST(),
) {
  const history = db.operationsHistory!;
  const current = new Map(db.students.map(student => [student.id, student]));
  const prior = new Map(previousStudents.map(student => [student.id, student]));
  for (const id of new Set([...prior.keys(), ...current.keys()])) {
    const student = current.get(id);
    const state = student ? studentState(student) : null;
    const timeline = history.students[id] ??= { states: [], events: [], periods: [] };
    const previous = timeline.states.at(-1)?.state ?? null;
    if (JSON.stringify(previous) === JSON.stringify(state)) continue;
    if (previous?.usingTransport && !state?.usingTransport) timeline.events.push({ date, kind: "Left", state: previous });
    if (state?.usingTransport && !previous?.usingTransport) timeline.events.push({ date, kind: "Joined", state });
    if (!student) timeline.archived = prior.get(id);
    if (timeline.states.at(-1)?.date === date) timeline.states[timeline.states.length - 1] = { date, state };
    else timeline.states.push({ date, state });
  }
}

export function operationsStudents(db: DbSchema, schoolId: string): StudentRecord[] {
  return [...db.students, ...Object.values(db.operationsHistory?.students ?? {}).flatMap(timeline => timeline.archived ? [timeline.archived] : [])]
    .filter(student => student.schoolId === schoolId);
}

export function transportOperationsStudents(db: DbSchema, schoolId: string): StudentRecord[] {
  const routes = new Set(db.routes.filter(route => route.schoolId === schoolId).map(route => route.id));
  return operationsStudents(db, schoolId).filter(student => {
    const timeline = db.operationsHistory?.students[student.id];
    return Boolean(student.routeId && routes.has(student.routeId)) ||
      Boolean(timeline?.states.some(entry => entry.state?.usingTransport && entry.state.routeId && routes.has(entry.state.routeId))) ||
      Boolean(timeline?.periods.some(period => period.routeId && routes.has(period.routeId)));
  });
}

export function recordedStudentDay(timeline: StudentTimeline | undefined, date: string) {
  const entry = [...(timeline?.states ?? [])].reverse().find(entry => entry.date <= date);
  const period = timeline?.periods.find(period => period.start <= date && (!period.end || date < period.end));
  const stateFor = (period: HistoricalPeriod): StudentState => ({
    usingTransport: !!period.routeId, routeId: period.routeId, pickup: "", drop: "",
  });
  const events = (timeline?.periods ?? []).flatMap<StudentTimeline["events"][number]>(period => {
    if (!period.routeId) return [];
    if (period.start === date) return [{ date, kind: "Joined" as const, state: stateFor(period) }];
    if (period.end === date) return [{ date, kind: "Left" as const, state: stateFor(period) }];
    return [];
  });
  if (entry) return { recorded: true, state: entry.state, events: [...events, ...(timeline?.events.filter(event => event.date === date) ?? [])] };
  const left = events.find(event => event.kind === "Left");
  return {
    recorded: !!period || !!left,
    state: period ? stateFor(period) : left ? { ...left.state, usingTransport: false } : null,
    events,
  };
}

export function recordedServiceEvents(timeline: StudentTimeline | undefined) {
  if (!timeline) return [];
  const dates = new Set([...timeline.events.map(event => event.date), ...timeline.periods.flatMap(period => period.end ? [period.start, period.end] : [period.start])]);
  return [...dates].sort((a, b) => b.localeCompare(a)).flatMap(date => recordedStudentDay(timeline, date).events);
}

export function saveHistoricalPeriod(db: DbSchema, schoolId: string, id: string, input: unknown): string | null {
  const student = operationsStudents(db, schoolId).find(student => student.id === id);
  const timeline = db.operationsHistory?.students[id];
  if (!student || !timeline) return "Student not found.";
  const cutoff = timeline.states[0]?.date;
  const { start, end, routeId } = (input ?? {}) as Partial<HistoricalPeriod>;
  if (routeId !== null && (typeof routeId !== "string" || !routeId)) return "Select a school route or Not Using Transport.";
  if (!cutoff || !isOperationsDate(start) || start >= cutoff || (end !== null && (!isOperationsDate(end) || start >= end || end > cutoff))) {
    return `Enter dates before tracked history. The end date may be ${cutoff ?? "the first tracked day"}.`;
  }
  const firstState = timeline.states[0]?.state;
  if (end === null && (!firstState || (routeId ? firstState.routeId !== routeId || !firstState.usingTransport : firstState.usingTransport))) {
    return "An open period must match the first tracked assignment. Enter a leaving or end date.";
  }
  if (routeId && !db.routes.some(route => route.id === routeId && route.schoolId === schoolId)) return "Select a school route.";
  if (timeline.periods.some(period => start < (period.end ?? cutoff) && period.start < (end ?? cutoff))) return "The dates overlap an existing history period.";
  timeline.periods.push({ start, end, routeId: routeId || null });
  timeline.periods.sort((a, b) => a.start.localeCompare(b.start));
  return null;
}
