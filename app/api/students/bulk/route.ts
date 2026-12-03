import { readStudentWorkspace, withStudentStorageErrors, type StudentActor } from "@/lib/db/student-workspace";
import { importStudentRows } from "@/lib/transport/student-import-store";
import { NextResponse, type NextRequest } from "next/server";
import { read, utils, write } from "xlsx";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";

import { extractStudentDocument, studentDocumentAI } from "@/lib/transport/student-document-ai";
import {
  STUDENT_FILE_LIMIT, STUDENT_IMPORT_LIMIT, normalizeRoute, routeAliases, rowsFromSheet,
  studentColumns, studentFieldOrder, studentMatchesText, validateStudentRows,
} from "@/lib/transport/student-import";

export const runtime = "nodejs";

async function extractFile(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) throw new Error("Choose a non-empty Excel, CSV, or PDF file.");
  if (file.size > STUDENT_FILE_LIMIT) throw new Error("Upload a file up to 10 MB.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  const bytes = Buffer.from(await file.arrayBuffer());
  const warnings: string[] = [];
  if (extension === "pdf" && bytes.subarray(0, 5).toString() === "%PDF-") {
    const result = await extractStudentDocument([{
      type: "input_file", filename: "student-list.pdf", file_data: `data:application/pdf;base64,${bytes.toString("base64")}`,
    }]) as { rows?: unknown[] };
    return { rows: Array.isArray(result.rows) ? result.rows : [], warnings };
  }
  const xlsx = extension === "xlsx" && bytes.readUInt8(0) === 0x50 && bytes[1] === 0x4b;
  const xls = extension === "xls" && (bytes.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1"
    || (bytes[0] === 0x09 && [0, 2, 4, 8].includes(bytes[1])));
  const csv = extension === "csv" && !bytes.includes(0);
  if (!xlsx && !xls && !csv) throw new Error("Upload a valid .xlsx, .xls, .csv, or .pdf file.");

  let workbook;
  try {
    workbook = read(csv ? new TextDecoder("utf-8", { fatal: true }).decode(bytes) : bytes, { type: csv ? "string" : "buffer", ...(csv ? { FS: ",", raw: true } : {}), sheetRows: STUDENT_IMPORT_LIMIT + 30, cellFormula: false, cellHTML: false, dense: true });
  } catch {
    throw new Error("Unable to read the workbook. Check that it opens in Excel and is not password-protected.");
  }
  const sheets = workbook.SheetNames.map(name => ({
    name,
    cells: utils.sheet_to_json<string[]>(workbook.Sheets[name], { header: 1, raw: false, defval: "", blankrows: false }),
  })).filter(sheet => sheet.cells.length);
  if (sheets.some(sheet => sheet.cells.length >= STUDENT_IMPORT_LIMIT + 30)) {
    throw new Error(`Split the workbook into files of at most ${STUDENT_IMPORT_LIMIT} student rows.`);
  }
  const rows = [];
  for (const { name, cells } of sheets) {
    const parsed = rowsFromSheet(cells, name);
    if (parsed) rows.push(...parsed);
    else if (!csv && form?.get("allowAI") === "true") {
      const input = JSON.stringify({ sheet: name, rows: cells });
      if (input.length > 150000) throw new Error("The unrecognized worksheet is too large for AI extraction. Split it or add standard column headers.");
      const result = await extractStudentDocument([{ type: "input_text", text: input }]) as { rows?: unknown[] };
      if (Array.isArray(result.rows) && result.rows.length) rows.push(...result.rows);
      else warnings.push(`No student rows found on worksheet “${name}”.`);
    } else {
      warnings.push(`Worksheet “${name}” was skipped because its Student Name and Student ID or Class headers could not be identified.`);
    }
  }
  if (!rows.length && warnings.length) throw new Error(warnings[0] + " Check the headers or enable AI extraction.");
  return { rows, warnings };
}

async function resolveRoute(actor: StudentActor, query: string) {
  const { schoolId } = actor;
  const db = (await readStudentWorkspace(actor));
  const routes = db.routes.filter(route => route.schoolId === schoolId);
  const buses = new Map(db.vehicles.filter(bus => bus.schoolId === schoolId).map(bus => [bus.id, bus.regNo]));
  const choices = routes.map(route => ({
    id: route.id, name: route.name, code: route.routeCode, number: route.routeNo, bus: buses.get(route.vehicleId || ""),
  }));
  const normalized = normalizeRoute(query);
  if (!normalized) return null;
  if (["all", "all routes", "all students", "show all students"].includes(normalized)) return "all";
  if (["unassigned", "unassigned students", "show unassigned students"].includes(normalized)) return "unassigned";
  const aliases = routes.map(route => ({ id: route.id, names: routeAliases(route, buses.get(route.vehicleId || "")) }));
  const exact = aliases.filter(route => route.names.includes(normalized));
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return null;
  if (!process.env.OPENAI_API_KEY?.trim()) {
    const phrase = aliases.filter(route => route.names.some(name =>
      name.length >= 3 && ` ${normalized} `.includes(` ${name} `)));
    return phrase.length === 1 ? phrase[0].id : null;
  }
  const result = await studentDocumentAI(
    "Resolve the requested single bus route using the provided route catalog only. Match names, codes, route numbers or bus registrations. " +
    "If no single route is identifiable or multiple routes are requested, use null. Use 'all' or 'unassigned' only if explicitly requested. " +
    "Never invent an ID. Return the filter only.",
    [{ type: "input_text", text: JSON.stringify({ query, routes: choices }) }], "student_route_filter", {
      type: "object", additionalProperties: false, required: ["routeId"],
      properties: { routeId: { type: ["string", "null"] } },
    }, 200,
  ) as { routeId?: string | null };
  return result.routeId === "all" || result.routeId === "unassigned" || routes.some(route => route.id === result.routeId)
    ? result.routeId : null;
}

async function POSTHandler(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  const { schoolId } = auth.user;
  if (Number(req.headers.get("content-length") || 0) > STUDENT_FILE_LIMIT + 1024 * 1024) {
    return jsonErr(req, "The upload exceeds the 10 MB file limit.", 413);
  }
  if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    try {
      const { rows, warnings } = await extractFile(req);
      if (!rows.length || rows.length > STUDENT_IMPORT_LIMIT) {
        return jsonErr(req, `The document must contain between 1 and ${STUDENT_IMPORT_LIMIT} student rows.`);
      }
      return jsonOk(req, { preview: validateStudentRows((await readStudentWorkspace(auth.user)), schoolId, rows), warnings });
    } catch (error) {
      return jsonErr(req, error instanceof Error ? error.message : "The document could not be processed.");
    }
  }
  const body = await req.json().catch(() => null);
  if (body?.action === "route_search") {
    if (auth.user.role !== "admin") return jsonErr(req, "Access denied.", 403);
    if (typeof body.query !== "string" || !body.query.trim() || body.query.length > 300) {
      return jsonErr(req, "Enter a route request up to 300 characters.");
    }
    try {
      const routeId = await resolveRoute(auth.user, body.query.trim());
      return routeId ? jsonOk(req, { routeId }) : jsonErr(req, "No single route matched. Enter its full name or code, or use the route list.");
    } catch (error) {
      return jsonErr(req, error instanceof Error ? error.message : "Route search is unavailable.", 502);
    }
  }
  if (body?.action !== "import" || !Array.isArray(body.rows) || !body.rows.length || body.rows.length > STUDENT_IMPORT_LIMIT) {
    return jsonErr(req, `Select between 1 and ${STUDENT_IMPORT_LIMIT} rows to import.`);
  }
  const result = await importStudentRows(auth.user, body.rows);
  return jsonOk(req, result, result.count ? 201 : 200);
}

async function GETHandler(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;
  const db = (await readStudentWorkspace(auth.user));
  const routeId = req.nextUrl.searchParams.get("routeId") || "all";
  const query = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const routes = new Map(db.routes.filter(route => route.schoolId === auth.user.schoolId).map(route => [route.id, route]));
  if (routeId !== "all" && routeId !== "unassigned" && !routes.has(routeId)) return jsonErr(req, "Route not found.", 404);
  const rows = db.students
    .filter(student => student.schoolId === auth.user.schoolId)
    .filter(student => routeId === "all" || (routeId === "unassigned" ? !student.routeId : student.routeId === routeId))
    .map(student => {
      const route = routes.get(student.routeId || "");
      const studentCode = student.studentCode || "";
      const section = student.section || student.cls.split(" ")[1] || "";
      if (!studentMatchesText({ ...student, section, routeName: route?.name, routeCode: route?.routeCode }, query)) return null;
      return [student.name, studentCode, student.cls, section, student.parentName, student.parentPhone,
        route?.name || "", "", student.pickupLocation || student.stop, student.dropStop || "", route ? "Yes" : "No"];
    }).filter(row => row !== null)
    .sort((a, b) => a[6].localeCompare(b[6]) || a[0].localeCompare(b[0]));
  const workbook = utils.book_new();
  const sheet = utils.aoa_to_sheet([studentFieldOrder.map(key => studentColumns[key]), ...rows]);
  sheet["!cols"] = [28, 22, 13, 13, 24, 19, 35, 25].map(wch => ({ wch }));
  utils.book_append_sheet(workbook, sheet, "Students");
  const buffer = write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new NextResponse(new Uint8Array(buffer), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": 'attachment; filename="students.xlsx"',
    "Cache-Control": "private, no-store",
  } });
}

export const POST = withStudentStorageErrors(POSTHandler);
export const GET = withStudentStorageErrors(GETHandler);
