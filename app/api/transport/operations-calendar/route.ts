import type { NextRequest } from "next/server";
import { jsonErr, jsonOk, requireRole } from "@/lib/auth/session";
import { readDb, todayIST } from "@/lib/db";
import { buildOperationsCalendar } from "@/lib/transport/operations-calendar";
import { calendarDates, type CalendarView } from "@/lib/transport/operations-dates";
import { isOperationsDate, OPERATIONS_ROLES } from "@/lib/transport/operations-history";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, OPERATIONS_ROLES);
  if (auth.error) return auth.error;
  const query = req.nextUrl.searchParams;
  const today = todayIST();
  const date = query.get("date") || today;
  const view = query.get("view") || "Month";
  if (!isOperationsDate(date) || date < "0001-01-07" || date > "9998-12-31" || !["Day", "Week", "Month"].includes(view)) {
    return jsonErr(req, "Select a valid date and calendar view.");
  }
  const db = (await readDb());
  const calendar = buildOperationsCalendar(db, auth.user.schoolId, {
    routeId: query.get("routeId") || undefined, vehicleId: query.get("vehicleId") || undefined,
  }, today);
  const days = calendarDates(date, view as CalendarView).map(calendar.day);
  const selected = days.find(day => day.date === date)!;
  return jsonOk(req, {
    today, trackingSince: db.operationsHistory?.since, selected,
    routes: calendar.routes, vehicles: calendar.vehicles, students: calendar.students,
    days: days.map(day => ({
      date: day.date, unknown: day.unknown, partialHistory: day.partialHistory,
      joined: day.rows.Joined.length, left: day.rows.Left.length, active: day.rows.Active.length,
      notUsing: day.rows["Not Using Transport"].length, events: day.events.map(event => event.title),
    })),
  });
}
