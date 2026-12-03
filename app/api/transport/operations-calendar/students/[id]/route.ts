import { personDays } from "@/lib/attendance/model";
import { queryAttendance } from "@/lib/attendance/store";
import type { NextRequest } from "next/server";
import { jsonErr, jsonOk, requireRole } from "@/lib/auth/session";
import { mutateDb, readDb, todayIST } from "@/lib/db";
import { buildOperationsCalendar } from "@/lib/transport/operations-calendar";
import { isOperationsDate, transportOperationsStudents, OPERATIONS_ROLES, recordedServiceEvents, saveHistoricalPeriod } from "@/lib/transport/operations-history";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const auth = await requireRole(req, OPERATIONS_ROLES);
  if (auth.error) return auth.error;
  const { id } = await params;
  const date = req.nextUrl.searchParams.get("date") || todayIST();
  if (!isOperationsDate(date)) return jsonErr(req, "Select a valid date.");
  const db = (await readDb());
  const student = transportOperationsStudents(db, auth.user.schoolId).find(item => item.id === id);
  if (!student) return jsonErr(req, "Student not found.", 404);
  const timeline = db.operationsHistory?.students[id];
  const calendar = buildOperationsCalendar(db, auth.user.schoolId);
  const daily = calendar.day(date);
  return jsonOk(req, {
    student: {
      id, name: student.name, code: student.studentCode ?? id, class: student.cls, section: student.section,
      currentRoute: calendar.routes.find(route => route.id === student.routeId)?.name,
      currentPickup: student.pickupLocation || student.stop, currentDrop: student.dropStop || student.pickupLocation || student.stop,
      active: student.active && !!student.routeId && !timeline?.archived, archived: !!timeline?.archived,
      rfidStatus: student.rfidStatus, consentRecorded: student.consentRecorded,
      ...(auth.user.role === "admin" ? { parentName: student.parentName, parentPhone: student.parentPhone,
        address: student.address, email: student.email, admissionDate: student.admissionDate, gender: student.gender } : {}),
    },
    selected: Object.entries(daily.rows).flatMap(([status, rows]) => rows.filter(row => row.id === id).map(row => ({ ...row, status }))),
    attendance: date <= todayIST() ? personDays(queryAttendance(db, auth.user,
      new URLSearchParams({ kind: "student", personId: id, from: date, to: date })).rows)
      .map(({ status, checkIn, checkOut }) => ({ status, checkIn, checkOut }))[0] : undefined,
    serviceEvents: recordedServiceEvents(timeline).map(event => ({
      date: event.date, kind: event.kind, route: calendar.routes.find(route => route.id === event.state.routeId)?.name,
    })),
    periods: timeline?.periods ?? [], firstTrackedDate: timeline?.states[0]?.date,
  });
}

export async function POST(req: NextRequest, { params }: Context) {
  const auth = await requireRole(req, OPERATIONS_ROLES);
  if (auth.error) return auth.error;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const error = (await mutateDb(db => {
    if (auth.user.role === "transport_admin" && !transportOperationsStudents(db, auth.user.schoolId).some(student => student.id === id)) return "Student not found.";
    return saveHistoricalPeriod(db, auth.user.schoolId, id, body);
  }));
  return error ? jsonErr(req, error, error === "Student not found." ? 404 : 400) : jsonOk(req, { message: "Historical period saved." }, 201);
}
