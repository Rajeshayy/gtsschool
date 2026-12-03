import { addDaysIST } from "../db/constants";

export type CalendarView = "Day" | "Week" | "Month";
export const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function monthStart(month: string, offset = 0) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}

export function operationDates(from: string, to: string): string[] {
  const dates = [];
  for (let date = from; date <= to; date = addDaysIST(date, 1)) dates.push(date);
  return dates;
}

export function calendarDates(date: string, view: CalendarView) {
  if (view === "Day") return [date];
  const weekStart = (day: string) => addDaysIST(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
  if (view === "Week") {
    const first = weekStart(date);
    return operationDates(first, addDaysIST(first, 6));
  }
  const month = date.slice(0, 7);
  const first = weekStart(monthStart(month));
  const last = weekStart(addDaysIST(monthStart(month, 1), -1));
  return operationDates(first, addDaysIST(last, 6));
}

