import { OPERATIONS_CALENDAR_PATH } from "./operations-history";
import { SUPERVISOR_HOME } from "./supervisor-navigation";
import { VEHICLE_DOCUMENT_PATH } from "./vehicle-documents";

export interface TransportNavItem {
  href: string;
  label: string;
  icon: string;
  alertBadge?: boolean;
  notifBadge?: boolean;
}

export const TRANSPORT_NAV_ITEMS: TransportNavItem[] = [
  { href: "/transport/dashboard", label: "Transport Dashboard", icon: "🚍" },
  { href: SUPERVISOR_HOME, label: "Supervisor Workspace", icon: "◈" },
  { href: "/transport/buses", label: "Bus Management", icon: "🚌" },
  { href: VEHICLE_DOCUMENT_PATH, label: "Vehicle Documents", icon: "📄" },
  { href: "/transport/repair-complaints", label: "Repair Complaints", icon: "🔧" },
  { href: "/transport/vehicle-repair", label: "Vehicle Repair", icon: "🛠️" },
  { href: "/transport/drivers", label: "Driver Management", icon: "👨‍✈️" },
  { href: "/transport/routes", label: "Bus Routes", icon: "🛣️" },
  { href: "/transport/tracking", label: "Live Bus Tracking", icon: "📍" },
  { href: "/transport/trips", label: "Trip Management", icon: "🚦" },
  { href: "/transport/students", label: "Transport Students", icon: "👨‍🎓" },
  { href: "/transport/students/bulk", label: "Bulk Student Upload", icon: "↑" },
  { href: OPERATIONS_CALENDAR_PATH, label: "Calendar", icon: "📅" },
  { href: "/transport/schedule", label: "Transport Schedule", icon: "📅" },
  { href: "/transport/alerts", label: "Alerts & Incidents", icon: "⚠️", alertBadge: true },
  { href: "/transport/notifications", label: "Notifications", icon: "🔔", notifBadge: true },
  { href: "/transport/reports", label: "Transport Reports", icon: "📊" },
  { href: "/transport/external-users", label: "Transport Supervisor", icon: "🔐" },
  { href: "/transport/settings", label: "Transport Settings", icon: "⚙️" },
];
