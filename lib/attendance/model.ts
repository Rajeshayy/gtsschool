export const attendanceKinds = ["driver", "student", "teacher"] as const;
export type AttendanceKind = typeof attendanceKinds[number];

export const statuses = ["Present", "Absent", "Late", "Half Day", "Leave"] as const;
export type AttendanceStatus = typeof statuses[number];

export interface AttendanceTeacher {
  id: string;
  schoolId: string;
  fullName: string;
  teacherCode: string;
  routeId?: string | null;
  department?: string;
  designation?: string;
  active: boolean;
}

export interface AttendancePerson {
  id: string;
  kind: AttendanceKind;
  name: string;
  code: string;
  cls?: string;
  section?: string;
  department?: string;
  designation?: string;
  bus?: string;
  route?: string;
  routeId?: string;
  pickup?: string;
  drop?: string;
  active: boolean;
}

export interface DailyAttendance {
  id: string;
  personId: string;
  date: string;
  checkIn: string;
  checkOut: string;
  status: AttendanceStatus;
  remarks: string;
  transportRouteId?: string;
  transportBus?: string;
  createdAt: string;
  updatedAt: string;
}

export type AttendanceRow = DailyAttendance & { person: AttendancePerson; shift?: string };

export function countAttendance(rows: AttendanceRow[]) {
  const totals = { Present: 0, Absent: 0, Late: 0, "Half Day": 0, Leave: 0 };
  for (const row of rows) totals[row.status]++;
  const attended = totals.Present + totals.Late + totals["Half Day"] * 0.5;
  return { ...totals, recorded: rows.length, rate: rows.length ? Math.round(1000 * attended / rows.length) / 10 : null };
}

export function personDays(rows: AttendanceRow[]) {
  const days = new Map<string, AttendanceRow>();
  for (const row of rows) {
    const key = row.person.kind + "|" + row.personId + "|" + row.date;
    const current = days.get(key);
    if (!current || (row.status === "Present" && current.status === "Absent") ||
      (row.status === current.status && row.updatedAt > current.updatedAt)) days.set(key, row);
  }
  return [...days.values()];
}

export function offsetDate(date: string, days: number) {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function attendanceLinks(base: string, includeTeachers = true) {
  return [
    { href: base + "/dashboard", label: "Transport Attendance Dashboard", icon: "▦" },
    { href: base + "/driver", label: "Driver Attendance", icon: "🚌" },
    { href: base + "/student", label: "Student Transport Attendance", icon: "🎓" },
    ...(includeTeachers ? [{ href: base + "/teachers", label: "Transport Teachers", icon: "📋" }, { href: base + "/teacher", label: "Teacher Transport Attendance", icon: "📋" }] : []),
    { href: base + "/reports", label: "Transport Attendance Reports", icon: "📊" },
  ];
}
