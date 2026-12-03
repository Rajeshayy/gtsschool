import { assignedBus } from "./assignments";
import type { DbSchema, RouteRecord } from "@/lib/db/types";
import { routePickupNames } from "./student-pickup";

export const STUDENT_IMPORT_LIMIT = 500;
export const STUDENT_FILE_LIMIT = 10 * 1024 * 1024;
export const studentColumns = {
  name: "Student Name", studentCode: "Student ID", cls: "Class", section: "Section",
  parentName: "Parent Name", parentPhone: "Parent Phone", route: "Assigned Route", bus: "Bus Number", stop: "Pickup Point", drop: "Drop-off Point", transport: "Uses Transport",
} as const;
export const studentFieldOrder = ["name", "studentCode", "cls", "section", "parentName", "parentPhone", "route", "bus", "stop", "drop", "transport"] as const;
export type StudentImportRow = Record<keyof typeof studentColumns, string> & { routeId: string; address: string };
export type StudentImportPreview = { row: StudentImportRow; routeName: string; errors: string[]; duplicate: boolean; transportUser: boolean };

const headings: Record<keyof typeof studentColumns | "address", string[]> = {
  name: ["name", "student", "student name", "full name"],
  studentCode: ["admission number", "admission no", "admission id", "adm no", "admission", "student id", "student code"],
  cls: ["class", "grade", "standard"], section: ["section", "sec", "division"],
  route: ["route", "route name", "route number", "route no", "route code", "bus route", "bus route no",
    "bus route number", "assigned route", "assigned route name"],
  bus: ["bus number", "bus no", "bus", "bus registration", "vehicle number"],
  stop: ["pickup drop location", "pickup stop", "pickup point", "pickup location", "stop", "boarding point"],
  drop: ["drop off point", "drop point", "drop stop", "drop off location", "drop location"],
  transport: ["uses transport", "transport user", "transport status", "school transport", "uses bus"],
  parentName: ["parent name", "guardian name", "parent"], parentPhone: ["parent phone", "parent phone number", "guardian phone", "contact number"],
  address: ["address", "home address"],
};
const keys = [...studentFieldOrder, "address"] as const;
const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
export const normalizeRoute = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const normalizedCode = (code: string) => code.trim().toUpperCase();

export function nextStudentCode(students: DbSchema["students"], reserved: string[] = [], start = students.length + 1) {
  const used = new Set([...students.map(student => student.studentCode || ""), ...reserved].map(normalizedCode));
  let number = start;
  while (used.has(`PA-2026-${String(number).padStart(3, "0")}`)) number++;
  return `PA-2026-${String(number).padStart(3, "0")}`;
}

export function readImportRow(value: unknown): StudentImportRow {
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    ...Object.fromEntries(keys.map(key => [key, clean(source[key])])) as Omit<StudentImportRow, "routeId">,
    routeId: clean(source.routeId),
  };
}

export function rowsFromSheet(cells: string[][], sheetName: string): StudentImportRow[] | null {
  const findColumns = (row: string[]) => row.map(cell => keys.find(key => headings[key].includes(normalizeRoute(cell))));
  const header = cells.findIndex(row => {
    const columns = findColumns(row);
    return columns.includes("name") && (columns.includes("studentCode") || columns.includes("cls"));
  });
  if (header < 0) return null;
  const columns = findColumns(cells[header]);
  const hasRoute = columns.includes("route") || columns.includes("bus");
  return cells.slice(header + 1).filter(row => row.some(cell => cell.trim()))
    .map(row => {
      const values: Partial<StudentImportRow> = {};
      columns.forEach((key, index) => {
        if (key && !values[key] && row[index]?.trim()) values[key] = row[index];
      });
      if (!hasRoute && /^(route|rt)[ -]?\d+$/i.test(sheetName.trim())) values.route = sheetName;
      return readImportRow(values);
    });
}

export function routeAliases(route: Pick<RouteRecord, "id" | "name" | "routeCode" | "routeNo">, bus?: string): string[] {
  return [route.id, route.name, route.routeCode, String(route.routeNo), `Route ${route.routeNo}`,
    `Route ${String(route.routeNo).padStart(2, "0")}`, `RT-${route.routeNo}`, `RT-${String(route.routeNo).padStart(2, "0")}`,
    bus].filter((value): value is string => Boolean(value)).map(normalizeRoute);
}

export function findStudentRoute<T extends Pick<RouteRecord, "id" | "name" | "routeCode" | "routeNo">>(
  routes: T[], query: string, busForRoute?: (route: T) => string | undefined
): T | undefined {
  const normalized = normalizeRoute(query);
  if (!normalized) return undefined;
  const byName = routes.find(route => normalizeRoute(route.name) === normalized);
  if (byName) return byName;
  const aliases = routes.filter(route => routeAliases(route, busForRoute?.(route)).includes(normalized));
  return aliases.length === 1 ? aliases[0] : undefined;
}

export function matchesStudentRoute(studentRouteId: string | null, filter: string): boolean {
  if (filter === "all") return true;
  if (filter === "unassigned") return !studentRouteId;
  return studentRouteId === filter;
}

export function studentMatchesText(student: {
  id?: string; name: string; studentCode?: string; cls: string; section?: string; parentName?: string; parentPhone?: string;
  pickupLocation?: string; stop?: string; routeName?: string | null; routeCode?: string;
}, query: string) {
  return !query || [student.studentCode, student.id, student.name, student.cls, student.section, student.parentName,
    student.parentPhone, student.pickupLocation || student.stop, student.routeName, student.routeCode]
    .join(" ").toLowerCase().includes(query);
}

export function validateStudentRows(db: Pick<DbSchema, "students" | "routes" | "vehicles">, schoolId: string, values: unknown[]): StudentImportPreview[] {
  const routes = db.routes.filter(route => route.schoolId === schoolId && route.active !== false);
  const lookup = new Map<string, Set<RouteRecord>>();
  const busLookup = new Map<string, Set<RouteRecord>>();
  for (const route of routes) {
    const vehicle = assignedBus(db, route);
    for (const alias of [vehicle?.busNumber, vehicle?.regNo].filter((value): value is string => Boolean(value)).map(normalizeRoute)) {
      const matches = busLookup.get(alias) ?? new Set();
      matches.add(route);
      busLookup.set(alias, matches);
    }
    for (const alias of routeAliases(route)) {
      const matches = lookup.get(alias) ?? new Set();
      matches.add(route);
      lookup.set(alias, matches);
    }
  }
  const existing = new Set(db.students.filter(student => student.schoolId === schoolId && student.studentCode)
    .map(student => normalizedCode(student.studentCode!)));
  const rows = values.map(readImportRow);
  const counts = new Map<string, number>();
  for (const row of rows) {
    const code = normalizedCode(row.studentCode);
    counts.set(code, (counts.get(code) || 0) + 1);
  }

  return rows.map(row => {
    const errors: string[] = [];
    const code = normalizedCode(row.studentCode);
    for (const key of ["name", "cls", "section"] as const) {
      if (!row[key]) errors.push(`${studentColumns[key]} is required.`);
    }
    for (const key of keys) {
      if (row[key].length > (key === "address" ? 1000 : 200)) errors.push(`${key === "address" ? "Address" : studentColumns[key]} is too long.`);
    }
    if (code && existing.has(code)) errors.push("Student ID already exists.");
    if (code && (counts.get(code) || 0) > 1) errors.push("Student ID is repeated in this upload.");
    const duplicate = Boolean(code && (existing.has(code) || (counts.get(code) || 0) > 1));
    if (row.parentPhone && !/^[+\d ()-]+$/.test(row.parentPhone) ||
        row.parentPhone && !/^\d{10,15}$/.test(row.parentPhone.replace(/\D/g, ""))) errors.push("Enter a valid parent contact number.");
    const requested = normalizeRoute(row.transport);
    const usesBus = ["yes", "true", "1", "active", "bus", "transport"].includes(requested);
    const noBus = ["no", "false", "0", "inactive", "unassigned", "no transport"].includes(requested);
    if (requested && !usesBus && !noBus) errors.push("Uses Transport must be Yes or No.");
    const routeHint = row.route && !["unassigned", "unassigned only"].includes(normalizeRoute(row.route));
    const routeMatches = row.routeId ? routes.filter(route => route.id === row.routeId) :
      routeHint ? [...(lookup.get(normalizeRoute(row.route)) ?? [])] : undefined;
    const busMatches = row.bus ? [...(busLookup.get(normalizeRoute(row.bus)) ?? [])] : undefined;
    const matches = routeMatches && busMatches ? routeMatches.filter(route => busMatches.includes(route)) : routeMatches ?? busMatches ?? [];
    const route = matches.length === 1 ? matches[0] : undefined;
    if (!route && (row.routeId || routeHint || row.bus || usesBus)) {
      errors.push(matches.length > 1 ? "Multiple routes match. Select a route." : "Select matching route and bus assignments.");
    }
    if (noBus && route) errors.push("A non-transport student cannot have a route or bus assignment.");
    for (const key of ["stop", "drop"] as const) {
      if (!row[key]) continue;
      const stop = route && routePickupNames(route).find(name => normalizeRoute(name) === normalizeRoute(row[key]));
      if (stop) row[key] = stop;
      else errors.push(`${studentColumns[key]} must be configured on the selected route.`);
    }
    return { row: { ...row, routeId: route?.id || "" }, routeName: route?.name || "", errors, duplicate, transportUser: Boolean(route) && !noBus };
  });
}
