import type { DbSchema, TransportAttendanceRecord, TransportAttendanceStatus } from "@/lib/db/types";

export type AttendancePersonType = TransportAttendanceRecord["personType"];
export const ATTENDANCE_PERSON_TYPES = ["student", "driver"] as const;

export function isAttendanceDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function attendancePeople(db: DbSchema) {
  return [
    ...(db.students || []).map(p => ({ personType: "student" as const, personId: p.id, code: p.studentCode || p.id, personName: p.name, departmentOrClass: `Class ${p.cls}`, active: p.active })),
    ...(db.drivers || []).map(p => ({ personType: "driver" as const, personId: p.id, code: p.employeeId || p.id, personName: p.name, departmentOrClass: "Transport", active: p.active !== false && p.availabilityStatus !== "Inactive" })),
  ];
}

export function attendanceHistory(db: Pick<DbSchema, "attendance">, personType: AttendancePersonType, personId: string, from: string, to: string) {
  // Old duplicate rows, if present, resolve to the most recently saved daily record.
  const byDate = new Map<string, TransportAttendanceRecord>();
  for (const entry of db.attendance || []) {
    if (entry.personType !== personType || entry.personId !== personId || entry.date < from || entry.date > to) continue;
    const previous = byDate.get(entry.date);
    if (!previous || entry.updatedAt > previous.updatedAt) byDate.set(entry.date, entry);
  }
  const days: { date: string; status: TransportAttendanceStatus | "Unmarked"; remarks: string; recordedBy: string | null; updatedAt: string | null }[] = [];
  for (let date = from; date <= to;) {
    const saved = byDate.get(date);
    days.push({ date, status: saved?.status || "Unmarked" as TransportAttendanceStatus | "Unmarked", remarks: saved?.remarks || "", recordedBy: saved?.recordedBy || null, updatedAt: saved?.updatedAt || null });
    const next = new Date(`${date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    date = next.toISOString().slice(0, 10);
  }
  const count = (status: string) => days.filter(day => day.status === status).length;
  const recorded = days.length - count("Unmarked");
  return { days: days.reverse(), summary: {
    calendarDays: days.length, recorded, present: count("Present"), absent: count("Absent"), late: count("Late"), leave: count("Leave"), unmarked: count("Unmarked"),
    attendanceRate: recorded ? Math.round((count("Present") + count("Late") + count("Half Day") * 0.5) * 1000 / recorded) / 10 : null,
  } };
}
