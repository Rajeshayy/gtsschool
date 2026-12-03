"use client";
import { PortalLogo } from "@/components/PortalLogo";
import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MONTHLY_REPORTS_PATH } from "@/lib/transport/operations-history";
import { attendanceLinks } from "@/lib/attendance/model";
import { TRANSPORT_NAV_ITEMS } from "@/lib/transport/navigation";

export interface NavSubItem {
  href: string;
  label: string;
  icon: string;
  badge?: number;
  exact?: boolean;
}

export interface NavGroup {
  id: string;
  label: string;
  icon: string;
  badge?: number;
  items: NavSubItem[];
}

export const ADMIN_NAV_ITEMS: { href: string; label: string; icon?: string }[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: "🏠" },
  { href: "/admin/users", label: "User Management", icon: "👥" },
  { href: "/admin/students", label: "Student Transport Registry", icon: "👨‍🎓" },
  { href: "/admin/drivers", label: "Drivers", icon: "👨‍✈️" },
  ...attendanceLinks("/transport/attendance"),
  ...TRANSPORT_NAV_ITEMS.map(item => ({ ...item, label: item.href === "/transport/dashboard" ? "Transport Dashboard" : item.label })),
  { href: "/admin/notifications", label: "System Notifications", icon: "🔔" },
  { href: MONTHLY_REPORTS_PATH, label: "Monthly Email Reports", icon: "✉" },
  { href: "/admin/reports", label: "Reports & Analytics", icon: "📈" },
  { href: "/admin/settings", label: "System Settings", icon: "⚙️" },
];

export function AdminSidebar({
  collapsed,
  mobileOpen,
  unreadCount = 0,
  openAlertsCount = 0,
  onCloseMobile,
  onToggleCollapse,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  unreadCount?: number;
  openAlertsCount?: number;
  onCloseMobile: () => void;
  onToggleCollapse?: () => void;
}) {
  const pathname = usePathname();

  // Define the comprehensive Department & Admin navigation groups
  const groups: NavGroup[] = useMemo(() => [
    {
      id: "users",
      label: "USER MANAGEMENT",
      icon: "👥",
      items: [
        { href: "/admin/users", label: "All Users", icon: "👥" },
        { href: "/admin/students", label: "Student Transport Registry", icon: "👨‍🎓" },
        { href: "/admin/drivers", label: "Drivers", icon: "👨‍✈️" },
        { href: "/admin/users", label: "Roles & Permissions", icon: "🛡️" },
      ],
    },
    {
      id: "transport",
      label: "TRANSPORT DEPARTMENT",
      icon: "🚌",
      badge: openAlertsCount > 0 ? openAlertsCount : undefined,
      items: TRANSPORT_NAV_ITEMS.map(item => ({
        ...item,
        label: item.href === "/transport/dashboard" ? "Transport Dashboard" : item.label,
        badge: item.alertBadge ? openAlertsCount : undefined,
      })),
    },
    {
      id: "attendance",
      label: "TRANSPORT ATTENDANCE",
      icon: "▦",
      items: attendanceLinks("/transport/attendance"),
    },
    {
      id: "reports",
      label: "REPORTS & ANALYTICS",
      icon: "📊",
      items: [
        { href: "/admin/reports", label: "Overall Reports", icon: "📈", exact: true },
        { href: MONTHLY_REPORTS_PATH, label: "Monthly Email Reports", icon: "✉" },
        { href: "/transport/reports", label: "Transport Reports", icon: "🚌" },
      ],
    },

  ], [openAlertsCount]);

  // Track accordion expand/collapse state for each department group
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    users: true,
    transport: false,
    reports: false,
  });

  // Auto-expand the matching department section whenever the route changes
  useEffect(() => {
    if (!pathname) return;
    if (pathname.startsWith("/transport/attendance")) {
      setOpenSections((prev) => ({ ...prev, attendance: true }));
    } else if (pathname.startsWith("/transport")) {
      setOpenSections((prev) => ({ ...prev, transport: true }));
    } else if (pathname.endsWith("/reports") || pathname === MONTHLY_REPORTS_PATH) {
      setOpenSections((prev) => ({ ...prev, reports: true }));
    } else if (
      pathname.startsWith("/admin/users") ||
      pathname.startsWith("/admin/students") ||
      pathname.startsWith("/admin/drivers")
    ) {
      setOpenSections((prev) => ({ ...prev, users: true }));
    }
  }, [pathname]);

  function toggleSection(groupId: string) {
    if (collapsed && onToggleCollapse) {
      onToggleCollapse();
    }
    setOpenSections((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }

  function isLinkActive(href: string, exact = false): boolean {
    const cleanHref = href.split("?")[0];
    if (exact || cleanHref === "/admin/dashboard") {
      return pathname === cleanHref;
    }
    return pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
  }

  const showLabels = !collapsed || mobileOpen;

  return (
    <>
      <div
        className={`admin-backdrop ${mobileOpen ? "open" : ""}`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />
      <aside
        className={`admin-sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}
        aria-label="Super Admin Portal Navigation"
        style={{ width: showLabels ? 268 : 74 }}
      >
        {/* Brand Box with Premia Logo & Super Admin Identifier */}
        <div className="admin-brand-box" style={{ flexDirection: "column", gap: 3, padding: "8px 10px" }}>
          {!showLabels ? (
            <span className="admin-brand-mini" title="Premia Super Admin">PA</span>
          ) : (
            <>
              <div className="between" style={{ width: "100%", gap: 6, alignItems: "center" }}>
                <PortalLogo style={{ width: "auto", maxHeight: 34, objectFit: "contain" }} />
                <button
                  type="button"
                  className="admin-mobile-close"
                  style={{ color: "#1f1e1c", borderColor: "#d9d6ce" }}
                  onClick={onCloseMobile}
                  aria-label="Close sidebar"
                >
                  ✕
                </button>
              </div>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  color: "#4863aa",
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  textAlign: "center",
                  borderTop: "1px solid #efede7",
                  paddingTop: 4,
                  width: "100%",
                }}
              >
                SUPER ADMIN PORTAL
              </div>
            </>
          )}
        </div>

        {/* Scrollable Navigation Structure */}
        <nav className="admin-nav" style={{ paddingRight: 4 }}>
          {/* MAIN SECTION */}
          {showLabels && <div className="admin-nav-section-title">MAIN</div>}
          <Link
            href="/admin/dashboard"
            className={`admin-nav-link ${isLinkActive("/admin/dashboard", true) ? "active" : ""}`}
            onClick={onCloseMobile}
            title="Super Admin Dashboard"
            aria-current={isLinkActive("/admin/dashboard", true) ? "page" : undefined}
          >
            <span className="admin-nav-icon" aria-hidden="true">🏠</span>
            {showLabels && <span style={{ fontWeight: 600 }}>Dashboard</span>}
          </Link>

          {/* DEPARTMENT ACCORDIONS */}
          {groups.map((group) => {
            const isOpen = openSections[group.id] ?? false;
            const isGroupActive = group.items.some((it) => isLinkActive(it.href, it.exact));

            return (
              <div key={group.id} className="admin-nav-group" style={{ marginTop: 6 }}>
                {/* Accordion Toggle Header */}
                <button
                  type="button"
                  className={`admin-nav-group-btn ${isGroupActive ? "active" : ""}`}
                  onClick={() => toggleSection(group.id)}
                  title={group.label}
                  aria-expanded={isOpen}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: showLabels ? "8px 10px" : "10px 8px",
                  }}
                >
                  <div className="admin-nav-group-title" style={{ display: "flex", alignItems: "center", gap: 9 }}>
                    <span className="admin-nav-icon" aria-hidden="true">{group.icon}</span>
                    {showLabels && (
                      <span style={{ fontSize: 11.5, letterSpacing: "0.04em", fontWeight: 700 }}>
                        {group.label}
                      </span>
                    )}
                  </div>

                  {showLabels && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {group.badge != null && group.badge > 0 && (
                        <span className="admin-nav-badge">{group.badge}</span>
                      )}
                      <span
                        className={`admin-nav-chevron ${isOpen ? "open" : ""}`}
                        style={{
                          display: "inline-block",
                          transform: isOpen ? "rotate(90deg)" : "rotate(0deg)",
                          transition: "transform 0.2s ease",
                        }}
                      >
                        ▶
                      </span>
                    </div>
                  )}
                </button>

                {/* Collapsible Submenu Items */}
                {isOpen && showLabels && (
                  <div className="admin-nav-submenu">
                    {group.items.map((subItem, idx) => {
                      const active = isLinkActive(subItem.href, subItem.exact);
                      return (
                        <Link
                          key={`${subItem.href}-${idx}`}
                          href={subItem.href}
                          className={`admin-nav-sublink ${active ? "active" : ""}`}
                          onClick={onCloseMobile}
                          title={subItem.label}
                          aria-current={active ? "page" : undefined}
                        >
                          <span style={{ fontSize: 13, width: 18, textAlign: "center" }} aria-hidden="true">
                            {subItem.icon}
                          </span>
                          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                            {subItem.label}
                          </span>
                          {subItem.badge != null && subItem.badge > 0 && (
                            <span className="admin-nav-badge">{subItem.badge}</span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* SYSTEM SECTION */}
          {showLabels && <div className="admin-nav-section-title" style={{ marginTop: 10 }}>SYSTEM</div>}
          <Link
            href="/admin/notifications"
            className={`admin-nav-link ${isLinkActive("/admin/notifications") ? "active" : ""}`}
            onClick={onCloseMobile}
            title="Notifications"
          >
            <span className="admin-nav-icon" aria-hidden="true">🔔</span>
            {showLabels && <span>Notifications</span>}
            {showLabels && unreadCount > 0 && (
              <span className="admin-nav-badge">{unreadCount}</span>
            )}
          </Link>
          <Link
            href="/admin/settings"
            className={`admin-nav-link ${isLinkActive("/admin/settings") ? "active" : ""}`}
            onClick={onCloseMobile}
            title="System Settings"
          >
            <span className="admin-nav-icon" aria-hidden="true">⚙️</span>
            {showLabels && <span>Settings</span>}
          </Link>
          <Link
            href="/admin/reports?tab=audit"
            className={`admin-nav-link ${pathname === "/admin/reports" ? "active" : ""}`}
            onClick={onCloseMobile}
            title="Audit Logs"
          >
            <span className="admin-nav-icon" aria-hidden="true">📜</span>
            {showLabels && <span>Audit Logs</span>}
          </Link>

          {/* ACCOUNT SECTION */}
          {showLabels && <div className="admin-nav-section-title" style={{ marginTop: 10 }}>ACCOUNT</div>}
          <Link
            href="/admin/settings"
            className="admin-nav-link"
            onClick={onCloseMobile}
            title="Super Admin Profile"
          >
            <span className="admin-nav-icon" aria-hidden="true">👤</span>
            {showLabels && <span>Profile</span>}
          </Link>
          <a
            href="/api/auth/logout"
            className="admin-nav-link logout"
            title="Logout"
            style={{ marginTop: 14 }}
          >
            <span className="admin-nav-icon" aria-hidden="true">🚪</span>
            {showLabels && <span>Logout</span>}
          </a>
        </nav>

        {/* Footer info in sidebar */}
        {showLabels && (
          <div
            style={{
              marginTop: 10,
              paddingTop: 8,
              borderTop: "1px solid rgba(255,255,255,0.08)",
              fontSize: 11,
              color: "#a9a6a0",
              textAlign: "center",
            }}
          >
            Premia Academy · All Departments Connected
          </div>
        )}
      </aside>
    </>
  );
}
