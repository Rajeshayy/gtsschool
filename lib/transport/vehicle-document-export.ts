import { renderReportPdf } from "./report-pdf";
import { utils, write } from "xlsx";
import { documentKinds, documentTypes, vehicleColumns, type VehicleDocumentRow } from "./vehicle-documents";

type Cell = string | number;

function exportRows(vehicles: VehicleDocumentRow[]): Cell[][] {
  const fields = ["Name", "Expiry Date", "Expiry Status", "Uploaded Time", "Approval Status"];
  return [
    [...vehicleColumns.map(([, label]) => label),
      ...documentTypes.flatMap(kind => fields.map(field => `${documentKinds[kind].label} — ${field}`))],
    ...vehicles.map(vehicle => [
      ...vehicleColumns.map(([key]) => vehicle[key] ?? ""),
      ...documentTypes.flatMap(kind => {
        const documents = vehicle.documents.filter(document => document.kind === kind);
        return documents.length ? [
          documents.map(document => document.name).join("\n"),
          documents.map(document => document.expiryDate).join("\n"),
          documents.map(document => document.expiryStatus).join("\n"),
          documents.map(document => document.uploadedAt).join("\n"),
          documents.map(document => document.decision?.status ?? "Pending").join("\n"),
        ] : ["", "", "Not Uploaded", "", "Not Submitted"];
      }),
    ]),
  ];
}

function csvCell(cell: Cell): string {
  if (typeof cell === "number") return String(cell);
  const safe = /^(?:\s*[=+@-]|[\t\r\n])/.test(cell) ? "'" + cell : cell;
  return '"' + safe.replace(/"/g, '""') + '"';
}

/** A paginated PDF using a standard PDF font and point-based placement. */
function vehiclePdf(vehicles: VehicleDocumentRow[]): Buffer {
  const pages: string[][] = [];
  let lines: string[] = [];
  const push = (line: string) => {
    if (lines.length === 54) {
      pages.push(lines);
      lines = [];
    }
    lines.push(line);
  };
  const special = new Map([["—", 151], ["–", 150], ["’", 146], ["‘", 145], ["“", 147], ["”", 148], ["•", 149]]);
  const add = (label: string, value: Cell) => {
    const text = `${label}: ${value === "" ? "—" : value}`.replace(/\s+/g, " ");
    const printable = Array.from(text, character => {
      const code = character.codePointAt(0)!;
      return code <= 255 || special.has(character) ? character : `[U+${code.toString(16).toUpperCase()}]`;
    }).join("");
    for (const line of printable.match(/.{1,84}(?:\s|$)|.{1,85}/gu) ?? []) push(line.trimEnd());
  };
  for (const vehicle of vehicles) {
    if (lines.length) { pages.push(lines); lines = []; }
    push(vehicle.regNo);
    push("");
    for (const [key, label] of vehicleColumns) add(label, vehicle[key] ?? "");
    push("");
    push("DOCUMENTS");
    for (const kind of documentTypes) {
      const documents = vehicle.documents.filter(document => document.kind === kind);
      if (!documents.length) add(documentKinds[kind].label, "Not Uploaded");
      for (const document of documents) {
        add(documentKinds[kind].label, document.name);
        add("  Expiry", `${document.expiryDate} | ${document.expiryStatus} | ${document.decision?.status ?? "Pending"}`);
        add("  Uploaded", document.uploadedAt);
      }
    }
  }
  if (!vehicles.length) push("No vehicles match these filters.");
  if (lines.length) pages.push(lines);

  return renderReportPdf("Vehicle Documents Management", pages);
}

export function exportVehicleDocuments(vehicles: VehicleDocumentRow[], format: string) {
  if (format === "pdf") return { file: vehiclePdf(vehicles), contentType: "application/pdf" };
  const rows = exportRows(vehicles);
  if (format === "csv") return {
    file: Buffer.from("\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n")),
    contentType: "text/csv; charset=utf-8",
  };
  const workbook = utils.book_new();
  const sheet = utils.aoa_to_sheet(rows);
  sheet["!cols"] = rows[0].map(cell => ({ wch: Math.min(45, Math.max(18, String(cell).length + 2)) }));
  sheet["!autofilter"] = { ref: sheet["!ref"]! };
  utils.book_append_sheet(workbook, sheet, "Vehicle Documents");
  return { file: write(workbook, { bookType: "xlsx", type: "buffer" }) as Buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}
