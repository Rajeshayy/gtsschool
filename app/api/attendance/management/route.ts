import { assignedBus, assignedRoute } from "@/lib/transport/assignments";
import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { requireRole } from "@/lib/auth/session";
import { readAttendanceWorkspace, mutateAttendanceWorkspace } from "@/lib/db/attendance-workspace";
import { countAttendance } from "@/lib/attendance/model";
import { AttendanceError, buildAttendanceDelete, isKind, queryAttendance, buildAttendanceSave } from "@/lib/attendance/store";
import { renderReportPdf } from "@/lib/transport/report-pdf";

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json({ success: status < 400, ...body }, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(error: unknown) {
  if (error instanceof AttendanceError) return reply({ error: error.message }, error.status);
  console.error("Attendance operation failed", error);
  return reply({ error: "Attendance could not be processed. Please try again." }, 500);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  try {
    const params = req.nextUrl.searchParams;
    const format = params.get("format");

    const db = await readAttendanceWorkspace(auth.user);
    const result = queryAttendance(db, auth.user, params);
    if (!format) {

      const routes = db.routes.filter(route => route.schoolId === auth.user.schoolId && route.active !== false)
        .map(route => {
          const bus = assignedBus(db, route);
          return { id: route.id, name: route.name, bus: bus?.busNumber || bus?.regNo || "" };
        });
      return reply({ ...result, routes });
    }

    const filename = `attendance-${params.get("kind") || "all"}-${result.from}-${result.to}`;
    let bytes: Buffer;
    let contentType: string;
    if (format === "xlsx") {
      const book = XLSX.utils.book_new();
      const sheet = XLSX.utils.aoa_to_sheet([
        ["Module", "Name", "ID", "Class", "Section", "Pickup Point", "Drop-off Point", "Bus", "Route", "Date", "Check-in", "Check-out", "Status", "Remarks"],
        ...result.rows.map(({ person, date, checkIn, checkOut, status, remarks }) => [
          person.kind, person.name, person.code, person.cls, person.section, person.pickup, person.drop,
          person.bus, person.route, date, checkIn, checkOut, status, remarks,
        ]),
      ]);
      sheet["!cols"] = [12, 26, 16, 10, 10, 20, 20, 16, 24, 14, 12, 12, 12, 40].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(book, sheet, "Attendance");
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([Object.fromEntries(Object.entries(countAttendance(result.rows)).filter(([key]) => key !== "rate"))]), "Summary");
      bytes = XLSX.write(book, { type: "buffer", bookType: "xlsx" });
      contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    } else if (format === "pdf") {

      const heading = [`${result.from} to ${result.to} | ${result.rows.length} transport records`, ""];
      const wrap = (value: string) => value.replace(/[^\x20-\x7e]/g, "?").match(/.{1,94}/g) ?? [];
      const pages = [[...heading]];
      let page = pages[0];
      for (const { person, date, checkIn, checkOut, status, remarks } of result.rows) {
        const details = [person.cls, person.section, person.pickup, person.drop, person.bus, person.route].filter(Boolean).join(" / ");
        const lines = [
          ...wrap(`${date} | ${person.kind} | ${person.name} (${person.code})`),
          ...wrap(`${status} | In ${checkIn || "-"} | Out ${checkOut || "-"}`),
          ...wrap(details),
          ...wrap(remarks.replace(/\s+/g, " ")),
          "",
        ];
        if (page.length + lines.length > 54) {
          page = [...heading];
          pages.push(page);
        }
        page.push(...lines);
      }
      if (!result.rows.length) page.push("No attendance records match the report filters.");
      bytes = renderReportPdf("Premia Academy | Transport Attendance Report", pages);
      contentType = "application/pdf";
    } else return reply({ error: "Choose Excel or PDF." }, 400);
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": contentType, "Content-Disposition": `attachment; filename="${filename}.${format}"`, "Cache-Control": "no-store",
    } });
  } catch (error) { return failure(error); }
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply({ error: "Expected JSON data." }, 415);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "Invalid attendance data." }, 400);
  try {
    if (body.action === "endTeacherTransport") {
      const teacherId = body.teacherId;
      if (typeof teacherId !== "string") return reply({ error: "Select a transport teacher." }, 400);
      await mutateAttendanceWorkspace(auth.user, db => {
        const teacher = db.teachers.find(item => item.id === teacherId && item.schoolId === auth.user.schoolId && item.routeId);
        if (!teacher) throw new AttendanceError("Transport teacher not found.", 404);
        teacher.routeId = null;
      });
      return reply({});
    }
    if (body.action === "addTeacher" || body.action === "assignTeacher") {
      const { fullName, teacherCode, routeId } = body;
      const fields = [fullName, teacherCode, routeId];
      if (fields.some(value => typeof value !== "string" || !value.trim() || value.trim().length > 100)) {
        return reply({ error: "Enter a teacher name, employee ID and transport route." }, 400);
      }
      const teacher = await mutateAttendanceWorkspace(auth.user, db => {
        const route = assignedRoute(db, auth.user.schoolId, routeId);
        if (!route || !assignedBus(db, route)) throw new AttendanceError("Select a route with an assigned bus.");
        const existing = db.teachers.find(item => item.schoolId === auth.user.schoolId && (item.teacherCode ?? "").toLowerCase() === teacherCode.trim().toLowerCase());
        if (existing && body.action === "addTeacher" && existing.routeId) throw new AttendanceError("This employee ID is already registered. Use the assignment action.", 409);
        if (existing) {
          existing.routeId = route.id;
          return { id: existing.id, routeId: route.id };
        }
        if (body.action === "assignTeacher") throw new AttendanceError("Teacher not found.", 404);
        const entry = { id: randomUUID(), schoolId: auth.user.schoolId, active: true,
          fullName: fullName.trim(), teacherCode: teacherCode.trim(), routeId: route.id };
        db.teachers.push(entry);
        return { id: entry.id, routeId: route.id };
      });
      return reply({ teacher }, 201);
    }
    if (typeof body.kind !== "string" || !isKind(body.kind)) return reply({ error: "Invalid attendance module." }, 400);
    return reply({ records: await mutateAttendanceWorkspace(auth.user, buildAttendanceSave(auth.user, body.kind, body)) });
  } catch (error) { return failure(error); }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  const kind = req.nextUrl.searchParams.get("kind");
  const id = req.nextUrl.searchParams.get("id");
  if (!kind || !isKind(kind) || !id) return reply({ error: "Choose an attendance record." }, 400);
  try {
    await mutateAttendanceWorkspace(auth.user, buildAttendanceDelete(auth.user, kind, id));
    return reply({});
  } catch (error) { return failure(error); }
}
