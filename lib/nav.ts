import type { Role } from "./supabase/server";

export interface NavItem {
  href: string;
  label: string;
  section: "Operations" | "Fleet" | "Setup";
  adminOnly?: boolean;
}

/** Portal menu. adminOnly items are hidden from the Transport manager (and blocked on the server). */
export const NAV: NavItem[] = [
  { href: "/today", label: "Today", section: "Operations" },
  { href: "/insights", label: "Insights", section: "Operations" },
  { href: "/daily-report", label: "Daily arrival report", section: "Operations" },
  { href: "/pickup-drop", label: "Pickup & drop report", section: "Operations" },
  { href: "/calendar", label: "School calendar", section: "Operations" },
  { href: "/live", label: "Live map", section: "Operations" },
  { href: "/rfid", label: "RFID attendance", section: "Operations" },
  { href: "/alerts", label: "Alerts", section: "Operations" },
  { href: "/complaints", label: "Complaints", section: "Operations" },
  { href: "/students", label: "Students", section: "Operations" },
  { href: "/routes", label: "Routes & stops", section: "Operations" },
  { href: "/routing", label: "Routing · AI or manual", section: "Operations" },
  { href: "/notices", label: "Notices & broadcast", section: "Operations" },
  { href: "/allocation", label: "Bus allocation", section: "Fleet" },
  { href: "/checks", label: "Pre-trip checks", section: "Fleet" },
  { href: "/gps", label: "GPS devices", section: "Fleet" },
  { href: "/expiry", label: "Expiry alerts", section: "Fleet" },
  { href: "/vehicles", label: "Buses & vans", section: "Fleet" },
  { href: "/drivers", label: "Drivers", section: "Fleet" },
  { href: "/fuel", label: "Fuel & maintenance", section: "Fleet" },
  { href: "/settings", label: "School settings", section: "Setup", adminOnly: true },
  { href: "/people", label: "People & access", section: "Setup", adminOnly: true },
];

export const navFor = (role: Role) => NAV.filter((n) => !n.adminOnly || role === "admin");
