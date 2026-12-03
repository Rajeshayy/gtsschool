import { daysUntil, todayIST } from "../db/constants";
import type { DbSchema, VehicleRecord } from "../db/types";

export const VEHICLE_DOCUMENT_PATH = "/transport/vehicle-documents";
export const VEHICLE_DOCUMENT_API = "/api/vehicle-documents";
export const VEHICLE_DOCUMENT_ROLES = ["admin", "transport_admin"] as const;
export const VEHICLE_TYPES = ["Bus", "Tempo Traveller", "Van"] as const;
export const VEHICLE_OWNERSHIPS = ["Owned", "Hire"] as const;

export const documentKinds = {
  registration: { label: "Vehicle Registration Certificate (RC)", section: "Registration Details", required: true },
  insurance: { label: "Insurance Certificate", section: "Insurance Documents", required: true, field: "insuranceExpiry" },
  pollution: { label: "Pollution Under Control (PUC) Certificate", section: "Pollution Certificate", required: true, field: "pucExpiry" },
  permit: { label: "Permit Certificate", section: "Permit Details", required: true, field: "permitExpiry" },
  roadTax: { label: "Road Tax Receipt", section: "Road Tax Details", required: true, field: "taxExpiry" },
  fitness: { label: "Fitness Certificate", section: "Fitness Certificate", required: true, field: "fcExpiry" },
  service: { label: "Vehicle Service Documents", section: "Service Documents", required: true, field: "nextServiceDate" },
  ehs: { label: "EHS Documents", section: "EHS Documents" },
  driver: { label: "Driver Compliance Documents", section: "Driver Details" },
  other: { label: "Other Documents", section: "Other Documents" },
} as const;
export type VehicleDocumentKind = keyof typeof documentKinds;
export const documentTypes = Object.keys(documentKinds) as VehicleDocumentKind[];
export const isDocumentKind = (value: string): value is VehicleDocumentKind => Object.hasOwn(documentKinds, value);
export const expiryStatuses = ["Valid", "Expiring Soon", "Expired", "Not Uploaded"] as const;
export type ExpiryStatus = typeof expiryStatuses[number];
export const expiryBadge: Record<ExpiryStatus, string> = { Valid: "ok", "Expiring Soon": "warn", Expired: "bad", "Not Uploaded": "" };
export type Decision = "Approved" | "Rejected";

export interface VehicleDocument {
  id: string;
  seriesId?: string;
  vehicleId: string;
  kind: VehicleDocumentKind;
  name: string;
  mimeType: string;
  size: number;
  expiryDate: string;
  uploadedAt: string;
  uploadedBy: string;
  replacedAt?: string;
  decision?: { status: Decision; by: string; at: string; comment: string };
}

export interface VehicleDocumentEvent {
  id: string;
  vehicleId: string;
  action: "Created" | "Updated" | "Uploaded" | "Replaced" | Decision;
  actor: string;
  at: string;
  description: string;
  documentId?: string;
}

export const profileFields = {
  offices: "Offices",
  manufacturingDate: "Manufacturing Date",
  registrationDate: "Registration Date",
  inductionDate: "Induction Date",
  ehs: "EHS",
  comments: "Comments",
  fuelType: "Fuel Type",
  permitType: "Permit Type",
  contractName: "Contract Name",
  challan: "Challan",
} as const;
export type ProfileField = keyof typeof profileFields;
export const profileDateFields = ["manufacturingDate", "registrationDate", "inductionDate"] as const;
export const vehicleExpiryFields = {
  insuranceExpiry: "Insurance Expiry Date", pucExpiry: "Pollution Certificate Expiry Date",
  permitExpiry: "Permit Expiry Date", taxExpiry: "Road Tax Expiry Date",
  fcExpiry: "Fitness Expiry Date", nextServiceDate: "Vehicle Service Expiry Date",
} as const;
export type VehicleExpiryField = keyof typeof vehicleExpiryFields;

export function linkedExpiryField(kind: VehicleDocumentKind): VehicleExpiryField | undefined {
  const rule = documentKinds[kind];
  return "field" in rule ? rule.field : undefined;
}

export interface VehicleDocumentProfile extends Partial<Record<ProfileField, string>> {
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export const vehicleColumns = [
  ["regNo", "Registration Number"], ["type", "Vehicle Type"], ["compliance", "Overall Compliance Status"],
  ["offices", "Offices"], ["manufacturingDate", "Manufacturing Date"], ["registrationDate", "Registration Date"],
  ["age", "Age (Years)"], ["inductionDate", "Induction Date"], ["duration", "Duration (Years)"],
  ...Object.entries(vehicleExpiryFields) as [VehicleExpiryField, string][],
  ["ehs", "EHS"], ["documentCount", "Documents Uploaded"], ["comments", "Comments"],
  ["approval", "Overall Approval Status"], ["fuelType", "Fuel Type"], ["ownership", "Vehicle Ownership"],
  ["permitType", "Permit Type"], ["otherDocuments", "Other Documents"], ["approvedBy", "Approved By"],
  ["approvedAt", "Approved Time"], ["createdBy", "Created By"], ["createdAt", "Created Time"],
  ["updatedBy", "Updated By"], ["updatedAt", "Updated Time"], ["contractName", "Contract Name"],
  ["driverName", "Driver Name"], ["driverPhone", "Driver Mobile Number"],
  ["driverCompliance", "Driver Compliance Status"], ["challan", "Challan"],
] as const;

export function expiryStatus(document?: Pick<VehicleDocument, "expiryDate">): ExpiryStatus {
  if (!document) return "Not Uploaded";
  const remaining = daysUntil(document.expiryDate);
  return remaining < 0 ? "Expired" : remaining <= 30 ? "Expiring Soon" : "Valid";
}

export function yearsSince(date?: string, today = todayIST()): number | null {
  if (!date || date > today) return null;
  return Number(today.slice(0, 4)) - Number(date.slice(0, 4)) - Number(today.slice(5) < date.slice(5));
}

export const complianceStatuses = ["Compliant", "Expiring Soon", "Non-compliant", "Incomplete"] as const;
export type ComplianceStatus = typeof complianceStatuses[number];
type DocumentView = VehicleDocument & { expiryStatus: ExpiryStatus };

export function getVehicleDocumentRows(db: DbSchema, schoolId: string) {
  const documentsByVehicle = new Map<string, DocumentView[]>();
  for (const document of db.vehicleDocuments ?? []) {
    if (document.replacedAt) continue;
    const documents = documentsByVehicle.get(document.vehicleId) ?? [];
    documents.push({ ...document, expiryStatus: expiryStatus(document) });
    documentsByVehicle.set(document.vehicleId, documents);
  }
  const drivers = new Map(db.drivers.filter(driver => driver.schoolId === schoolId).map(driver => [driver.id, driver]));
  return db.vehicles.filter(vehicle => vehicle.schoolId === schoolId).map(vehicle => {
    const profile = db.vehicleDocumentProfiles?.[vehicle.id] ?? {};
    const documents = documentsByVehicle.get(vehicle.id) ?? [];
    const driver = drivers.get(vehicle.driverId ?? "");
    const byKind = (kind: VehicleDocumentKind) => documents.filter(document => document.kind === kind);
    const rejected = documents.some(document => document.decision?.status === "Rejected");
    const pending = documents.some(document => !document.decision);
    const approval = !documents.length ? "Not Submitted" : rejected ? "Rejected" : pending ? "Pending" : "Approved";
    const approved = documents.flatMap(document => document.decision?.status === "Approved" ? [document.decision] : [])
      .sort((a, b) => b.at.localeCompare(a.at))[0];
    const compliance: ComplianceStatus = rejected || documents.some(document => document.expiryStatus === "Expired") ? "Non-compliant"
      : documents.some(document => document.expiryStatus === "Expiring Soon") ? "Expiring Soon"
      : documentTypes.some(kind => "required" in documentKinds[kind] && !byKind(kind).length) || pending ? "Incomplete" : "Compliant";
    const driverDocuments = byKind("driver");
    const driverCompliance = !driver ? "Unassigned"
      : [driver.licenceExpiry, driver.badgeExpiry, driver.policeExpiry, driver.medicalExpiry].some(date => date && daysUntil(date) < 0) ||
        driverDocuments.some(document => document.expiryStatus === "Expired" || document.decision?.status === "Rejected") ? "Non-compliant"
      : driverDocuments.some(document => document.expiryStatus === "Expiring Soon") ? "Expiring Soon"
      : driver.licenceExpiry && driver.policeVerified === "Done" && driverDocuments.length && driverDocuments.every(document => document.decision?.status === "Approved") ? "Compliant" : "Incomplete";
    const dates = Object.fromEntries(documentTypes.flatMap(kind => {
      const field = linkedExpiryField(kind);
      return field ? [[field, byKind(kind)[0]?.expiryDate ?? vehicle[field] ?? ""]] : [];
    })) as Record<VehicleExpiryField, string>;
    return {
      ...profile, ...dates, id: vehicle.id, driverId: vehicle.driverId, regNo: vehicle.regNo, type: vehicle.type,
      ownership: vehicle.ownership, age: yearsSince(profile.manufacturingDate), duration: yearsSince(profile.inductionDate),
      compliance, approval, approvedBy: approved?.by, approvedAt: approved?.at,
      driverName: driver?.name, driverPhone: driver?.phone, driverCompliance, documentCount: documents.length,
      otherDocuments: byKind("other").map(document => document.name).join(", "), documents,
    };
  }).sort((a, b) => a.regNo.localeCompare(b.regNo));
}

export type VehicleDocumentRow = ReturnType<typeof getVehicleDocumentRows>[number];

export const filterKeys = ["q", "type", "compliance", "documentType", "expiry", "driverName", "offices", "contractName", "summary"] as const;
export type VehicleDocumentFilters = Partial<Record<typeof filterKeys[number], string>>;

export function filterVehicleDocumentRows(rows: VehicleDocumentRow[], filters: VehicleDocumentFilters) {
  const reg = (value: string) => value.toLowerCase().replace(/[\s-]+/g, "");
  const query = reg(filters.q ?? "");
  const kinds = isDocumentKind(filters.documentType ?? "") ? [filters.documentType as VehicleDocumentKind] : documentTypes;
  return rows.filter(row => {
    if (query && !reg(row.regNo).includes(query)) return false;
    if (filters.type && row.type !== filters.type) return false;
    if (filters.compliance && row.compliance !== filters.compliance) return false;
    if (filters.driverName && row.driverName !== filters.driverName) return false;
    if (filters.offices && row.offices !== filters.offices) return false;
    if (filters.contractName && row.contractName !== filters.contractName) return false;

    const documents = row.documents.filter(document => kinds.includes(document.kind));
    if (filters.expiry === "Not Uploaded") {
      return !filters.summary && kinds.some(kind => !documents.some(document => document.kind === kind));
    }
    if (!filters.expiry && !filters.documentType && !filters.summary) return true;
    return documents.some(document => {
      if (filters.expiry && document.expiryStatus !== filters.expiry) return false;
      if (filters.summary === "Pending") return !document.decision;
      return !filters.summary || filters.summary === "Uploaded" || document.expiryStatus === filters.summary;
    });
  });
}

export function summarizeVehicleDocuments(rows: VehicleDocumentRow[]) {
  const documents = rows.flatMap(row => row.documents);
  return {
    vehicles: rows.length,
    uploaded: documents.length,
    valid: documents.filter(document => document.expiryStatus === "Valid").length,
    expiring: documents.filter(document => document.expiryStatus === "Expiring Soon").length,
    expired: documents.filter(document => document.expiryStatus === "Expired").length,
    pending: documents.filter(document => !document.decision).length,
  };
}

export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type VehicleDocumentForm = Pick<VehicleRecord, "regNo" | "type" | "ownership" | "driverId"> &
  Partial<Record<ProfileField | VehicleExpiryField, string>>;
