import { SUPERVISOR_VEHICLE_REPAIR_PAGE } from "./vehicle-repairs";

export const SUPERVISOR_HOME = "/external-transport";

export const SUPERVISOR_NAV = [
  { href: SUPERVISOR_HOME, label: "Overview", icon: "◈", group: "Workspace" },
  { href: `${SUPERVISOR_HOME}/bus-allocation`, label: "Bus Allocation", icon: "▦", group: "Workspace" },
  { href: `${SUPERVISOR_HOME}/route-monitoring`, label: "Route Monitoring", icon: "⌁", group: "Workspace" },
  { href: `${SUPERVISOR_HOME}/bus-operations`, label: "Bus Operations", icon: "◎", group: "Workspace" },
  { href: `${SUPERVISOR_HOME}/tracking`, label: "Live Tracking", icon: "⌖", group: "Workspace" },
  { href: `${SUPERVISOR_HOME}/student-directory`, label: "Student Directory", icon: "▤", group: "Records" },
  { href: `${SUPERVISOR_HOME}/repair-complaints`, label: "Repair Complaints", icon: "◇", group: "Records" },
  { href: SUPERVISOR_VEHICLE_REPAIR_PAGE, label: "Vehicle Repair", icon: "✦", group: "Records" },
] as const;

export function isSupervisorPage(pathname: string) {
  return SUPERVISOR_NAV.some(item => item.href === pathname);
}
