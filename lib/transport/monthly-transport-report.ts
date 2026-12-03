import { createHash } from "node:crypto";
import { utils, write } from "xlsx";
import { addDaysIST, mutateDb, readDb, todayIST, type DbSchema } from "../db";
import { buildOperationsCalendar } from "./operations-calendar";
import { monthStart, operationDates } from "./operations-dates";
import { isOperationsDate } from "./operations-history";
import { renderReportPdf } from "./report-pdf";

type Cell = string | number;
type Sheet = { name: string; rows: Cell[][] };

export interface MonthlyTransportMail {
  id: string;
  schoolId: string;
  month: string;
  recipient: string;
  trigger: "Scheduled" | "Manual";
  actor: string;
  status: "Pending" | "Accepted" | "Failed";
  attempts: number;
  attemptedAt: string;
  providerId?: string;
  error?: string;
  snapshot?: { from: string; sheets: Sheet[] };
}

export function lastCompletedMonth(date = todayIST()) {
  return monthStart(date.slice(0, 7), -1).slice(0, 7);
}

export function validReportMonth(month: unknown, today = todayIST()): month is string {
  return typeof month === "string" && /^\d{4}-\d\d$/.test(month) &&
    isOperationsDate(month + "-01") && month >= "0001-01" && month <= today.slice(0, 7);
}

export function buildMonthlyTransportReport(db: DbSchema, schoolId: string, month: string, today = todayIST()): Sheet[] {
  const campus = buildOperationsCalendar(db, schoolId, {}, today);
  const from = monthStart(month);
  const last = addDaysIST(monthStart(month, 1), -1);
  const through = last > today ? today : last;
  const days = operationDates(from, through).map(campus.day);
  const closing = days.at(-1)!;
  const distinct = (kind: "Joined" | "Left" | "Active" | "Not Using Transport", routeId?: string | null) =>
    new Set(days.flatMap(day => day.rows[kind].filter(row => routeId === undefined || row.routeId === routeId).map(row => row.id))).size;
  const totals = (filter: (day: typeof closing) => number) => days.reduce((sum, day) => sum + filter(day), 0);
  const trips = days.flatMap(day => day.assignments.filter(row => row.source === "Trip"));
  const fleet = new Map<string, Cell[]>();
  for (const day of days) {
    for (const row of day.assignments) {
      if (!row.vehicleId) continue;
      const key = JSON.stringify([row.vehicleId, row.routeId, row.driverId, row.vehicleRegNo, row.vehicleType, row.ownership, row.seats, row.driverName]);
      const entry = fleet.get(key) ?? [row.vehicleRegNo ?? row.vehicleId, row.vehicleType ?? "", row.ownership ?? "",
        row.seats ?? "", row.routeName, row.driverName ?? "", day.date, day.date, 0, 0];
      entry[7] = day.date;
      if (row.source === "Trip") entry[8] = Number(entry[8]) + 1;
      if (row.source === "Trip" && row.status === "Completed") entry[9] = Number(entry[9]) + 1;
      fleet.set(key, entry);
    }
  }
  return [
    { name: "Monthly Summary", rows: [
      ["Metric", "Value"], ["School", db.school.name], ["Period start", from], ["Period through", through],
      ["Students using transport during period (distinct)", distinct("Active")],
      ["Students who joined (distinct)", distinct("Joined")], ["Students who left (distinct)", distinct("Left")],
      ["Using transport on closing date", closing.rows.Active.length],
      ["Not using transport on closing date", closing.rows["Not Using Transport"].length],
      ["Unknown transport status on closing date", closing.unknown],
      ["Days before roster tracking began", days.filter(day => day.partialHistory).length],
      ["Recorded trips", trips.length], ["Completed trips", trips.filter(trip => trip.status === "Completed").length],
      ["Cancelled trips", trips.filter(trip => trip.status === "Cancelled").length],
      ["Recorded pre-trip checks", totals(day => day.checks.recorded)],
      ["Pre-trip checks with failures", totals(day => day.checks.failed)],
      ...(["Present", "Absent", "Late", "Leave"] as const).flatMap(status => [
        [`Student attendance marks - ${status}`, totals(day => day.attendance.students[status])],
        [`Driver attendance marks - ${status}`, totals(day => day.attendance.drivers[status])],
      ]),
      ["History coverage", "Enrollment counts include recorded periods and observed rides. Unknown records are excluded from non-use and enrollment events."],
      ["Attendance basis", "Daily counts use recorded student and driver marks. The same person can contribute on multiple days."],
    ] },
    { name: "Routes", rows: [
      ["Route", "Distinct active in period", "Distinct joined", "Distinct left", "Active on closing date", "Not using on closing date"],
      ...[...campus.routes, { id: null, name: "Unassigned" }].map(route => [
        route.name, distinct("Active", route.id), distinct("Joined", route.id), distinct("Left", route.id),
        closing.rows.Active.filter(row => row.routeId === route.id).length,
        closing.rows["Not Using Transport"].filter(row => row.routeId === route.id).length,
      ]),
    ] },
    { name: "Vehicle Assignments", rows: [
      ["Registration", "Vehicle type", "Ownership", "Seats", "Route", "Driver", "First recorded date", "Last recorded date", "Recorded trips", "Completed trips"],
      ...fleet.values(),
    ] },
    { name: "Daily Operations", rows: [
      ["Date", "Joined", "Left", "Active", "Not using", "Unknown", "History coverage", "Recorded trips", "Completed", "Cancelled",
        "Checks", "Checks with failures", "Student present", "Student absent", "Student late", "Student leave",
        "Driver present", "Driver absent", "Driver late", "Driver leave", "School events"],
      ...days.map(day => {
        const recorded = day.assignments.filter(row => row.source === "Trip");
        return [day.date, day.rows.Joined.length, day.rows.Left.length, day.rows.Active.length, day.rows["Not Using Transport"].length,
          day.unknown, day.partialHistory ? "Partial" : "Tracked", recorded.length,
          recorded.filter(row => row.status === "Completed").length, recorded.filter(row => row.status === "Cancelled").length,
          day.checks.recorded, day.checks.failed, ...Object.values(day.attendance.students), ...Object.values(day.attendance.drivers),
          day.events.map(event => event.title).join(", ")];
      }),
    ] },
    { name: "Trip Log", rows: [
      ["Date", "Route", "Shift", "Registration", "Driver", "Status", "Departure", "Arrival", "Boarded", "Absent", "Notes"],
      ...days.flatMap(day => day.assignments.filter(row => row.source === "Trip").map(row => [
        day.date, row.routeName, row.shift, row.vehicleRegNo ?? row.vehicleId ?? "", row.driverName ?? row.driverId ?? "",
        row.status, row.departure, row.arrival, row.boarded, row.absent, row.notes,
      ])),
    ] },
    { name: "Saved Daily Reports", rows: [
      ["Date", "Route", "Route Number", "Driver", "Students", "Present", "Absent", "Remarks"],
      ...days.flatMap(day => day.reports.map(row => [day.date, row.routeName, row.routeNo, row.driverName,
        row.totalStudents, row.presentStudents, row.absentStudents, row.remarks])),
    ] },
  ];
}

export function monthlyReportAttachments(sheets: Sheet[], month: string) {
  const book = utils.book_new();
  const pages: string[][] = [];
  for (const sheet of sheets) {
    const worksheet = utils.aoa_to_sheet(sheet.rows);
    worksheet["!cols"] = sheet.rows[0].map(cell => ({ wch: Math.max(14, Math.min(String(cell).length + 2, 44)) }));
    utils.book_append_sheet(book, worksheet, sheet.name);
    let lines = [sheet.name.toUpperCase(), ""];
    const add = (text: string) => {
      const printable = text.replace(/\s+/g, " ").replace(/[^\x20-\x7e\xa0-\xff]/gu,
        char => `[U+${char.codePointAt(0)!.toString(16).toUpperCase()}]`);
      for (const line of printable.match(/.{1,84}(?:\s|$)|.{1,85}/gu) ?? [""]) {
        if (lines.length === 54) {
          pages.push(lines);
          lines = [`${sheet.name.toUpperCase()} (CONTINUED)`, ""];
        }
        lines.push(line.trimEnd());
      }
    };
    for (const row of sheet.rows.slice(1)) {
      add(sheet.name === "Monthly Summary" ? `${row[0]}: ${row[1]}` : row
        .map((cell, index) => `${sheet.rows[0][index]}: ${cell}`).join(" | "));
      if (sheet.name !== "Monthly Summary") add("");
    }
    if (sheet.rows.length === 1) add("No records for this period.");
    pages.push(lines);
  }
  const base = `transport-operations-${month}`;
  return [
    { filename: base + ".xlsx", content: (write(book, { bookType: "xlsx", type: "buffer" }) as Buffer).toString("base64") },
    { filename: base + ".pdf", content: renderReportPdf(`Monthly Transport Operations | ${month}`, pages).toString("base64") },
  ];
}

function emailConfig() {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MONTHLY_TRANSPORT_EMAIL_FROM || process.env.VEHICLE_DOCUMENT_EMAIL_FROM;
  return key && from ? { key, from } : null;
}

export const monthlyEmailConfigured = () => !!emailConfig();
export const validRecipient = (email: string) => email.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email);

const inFlight = new Map<string, Promise<MonthlyTransportMail>>();

async function send(id: string, schoolId: string, month: string, trigger: MonthlyTransportMail["trigger"], actor: string) {
  const config = emailConfig();
  const job = (await mutateDb(db => {
    const records = db.monthlyTransportMail ??= [];
    let entry = records.find(record => record.id === id);
    if (entry?.status === "Accepted") return entry;
    if (!entry) {
      const recipient = db.monthlyTransportRecipients?.[schoolId];
      if (!recipient) throw new Error("Save a report recipient first.");
      entry = { id, schoolId, month, recipient, trigger, actor, status: "Pending", attempts: 0, attemptedAt: "" };
      records.push(entry);
    }
    entry.status = "Pending";
    entry.attempts++;
    entry.attemptedAt = new Date().toISOString();
    if (config && !entry.snapshot) {
      try {
        entry.snapshot = { from: config.from, sheets: buildMonthlyTransportReport(db, schoolId, month) };
      } catch (error) {
        console.error("Monthly transport report generation failed", error);
        entry.status = "Failed";
        entry.error = "Unable to generate the report attachments.";
      }
    }
    return entry;
  }));
  if (job.status !== "Pending") return job;
  let providerId: string | undefined;
  let error: string | undefined;
  try {
    if (!config || !job.snapshot) throw new Error("Monthly report email provider is not configured.");
    const attachments = monthlyReportAttachments(job.snapshot.sheets, month);
    if (attachments.reduce((size, item) => size + item.content.length, 0) > 39_000_000) {
      throw new Error("Report attachments exceed the email provider's size limit.");
    }
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json", "Idempotency-Key": `transport-monthly/${id}` },
      body: JSON.stringify({ from: job.snapshot.from, to: [job.recipient],
        subject: `Monthly Transport Operations Report | ${month}`,
        text: `The monthly transport operations report for ${month} is attached in Excel and PDF formats.`, attachments }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!result.ok) throw new Error(`Email provider returned HTTP ${result.status}.`);
    const resultBody = await result.json();
    if (typeof resultBody.id !== "string" || !resultBody.id) throw new Error("Email provider returned no message ID.");
    providerId = resultBody.id;
  } catch (failure) {
    error = failure instanceof Error ? failure.message : "Unable to send the report.";
  }
  return (await mutateDb(db => {
    const entry = db.monthlyTransportMail!.find(record => record.id === id)!;
    if (entry.status === "Accepted") return entry;
    entry.status = providerId ? "Accepted" : "Failed";
    entry.providerId = providerId;
    entry.error = error;
    if (providerId) delete entry.snapshot;
    return entry;
  }));
}

export async function sendMonthlyTransportReport(schoolId: string, month: string, trigger: MonthlyTransportMail["trigger"], actor: string, requestId = "") {
  const id = createHash("sha256").update(JSON.stringify([schoolId, month, trigger, requestId])).digest("hex");
  let existing = inFlight.get(id);
  if (!existing) {
    existing = send(id, schoolId, month, trigger, actor).finally(() => inFlight.delete(id));
    inFlight.set(id, existing);
  }
  return existing;
}

export async function runMonthlyTransportReports(today = todayIST()) {
  if (!today.endsWith("-01")) return { due: false, accepted: 0, failed: 0 };
  const db = (await readDb());
  const month = lastCompletedMonth(today);
  const schoolIds = Object.keys(db.monthlyTransportRecipients ?? {}).filter(schoolId =>
    validRecipient(db.monthlyTransportRecipients![schoolId]) && db.users.some(user => user.schoolId === schoolId && user.role === "admin" && user.active));
  let accepted = 0;
  let failed = 0;
  for (const schoolId of schoolIds) {
    const job = await sendMonthlyTransportReport(schoolId, month, "Scheduled", "Automatic");
    if (job.status === "Accepted") accepted++;
    else failed++;
  }
  return { due: true, accepted, failed };
}

let timer: ReturnType<typeof setInterval> | undefined;

export function startMonthlyTransportReports() {
  if (timer || !emailConfig() || process.env.MONTHLY_TRANSPORT_EXTERNAL_SCHEDULER === "true") return;
  const run = async () => void runMonthlyTransportReports().catch(error => console.error("Monthly transport report job failed", error));
  timer = setInterval(run, 60 * 60 * 1000);
  timer.unref();
  setImmediate(run).unref();
}
