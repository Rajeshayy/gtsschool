export const VEHICLE_REPAIRS_API = "/api/vehicle-repairs";
export const SUPERVISOR_VEHICLE_REPAIR_PAGE = "/external-transport/vehicle-repair";
export const VEHICLE_REPAIR_PARTS = [
  "Brakes", "Tyres and wheels", "Steering", "Suspension", "Engine", "Transmission",
  "Battery", "Electrical system", "Lights", "Cooling system", "Bodywork", "Doors and windows",
  "Safety equipment", "Other",
] as const;
export const MAX_REPAIR_BILLS = 3;
export const VEHICLE_REPAIR_NAME_LIMIT = 120;
export const VEHICLE_REPAIR_NOTES_LIMIT = 2000;

type RepairPart = (typeof VEHICLE_REPAIR_PARTS)[number];

interface RepairDetails {
  id: string;
  driverName: string;
  bills: { id: string; name: string; mimeType: string }[];
  createdAt: string;
  createdBy: string;
}

export interface NewVehicleRepair extends RepairDetails {
  busName: string;
  busNumber: string;
  parts: RepairPart[];
  notes: string;
  batteryNumber?: string;
}

export type VehicleRepair = NewVehicleRepair | (RepairDetails & {
  vehicle: string;
  parts: (RepairPart | "Battery and electrical")[];
});

export function isVehicleRepairRequest(pathname: string, method: string) {
  return pathname === VEHICLE_REPAIRS_API && (method === "GET" || method === "POST");
}
