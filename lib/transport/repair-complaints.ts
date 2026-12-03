export const REPAIR_COMPLAINTS_API = "/api/repair-complaints";
export const REPAIR_STATUSES = ["Open", "In Progress", "Resolved"] as const;
export type RepairStatus = (typeof REPAIR_STATUSES)[number];

export const REPAIR_LIMITS = { vehicle: 40, description: 2000, note: 1000 };

export interface RepairComplaint {
  id: string;
  driverName: string;
  vehicle: string;
  description: string;
  status: RepairStatus;
  createdAt: string;
  updates: {
    status: RepairStatus;
    note: string;
    updatedAt: string;
    updatedBy: string;
  }[];
}

export interface RepairComplaintRecord extends RepairComplaint {
  schoolId: string;
  driverUserId: string;
}

export function isRepairStatus(value: unknown): value is RepairStatus {
  return REPAIR_STATUSES.some(status => status === value);
}

export function isRepairManagementRequest(pathname: string, method: string) {
  return pathname === REPAIR_COMPLAINTS_API && (method === "GET" || method === "PATCH");
}
