"use client";
import { PortalLogo } from "@/components/PortalLogo";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { attendanceLinks } from "@/lib/attendance/model";
import { TRANSPORT_NAV_ITEMS } from "@/lib/transport/navigation";
export { TRANSPORT_NAV_ITEMS } from "@/lib/transport/navigation";

export function TransportSidebar({
  collapsed,
  mobileOpen,
  unreadCount,
  openAlertsCount,
  onCloseMobile,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  unreadCount: number;
  openAlertsCount: number;
  onCloseMobile: () => void;
}) {
  const pathname = usePathname();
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
        aria-label="Transport Department Navigation"
      >
        <div className="admin-brand-box" style={{ flexDirection: showLabels ? "column" : "row", alignItems: showLabels ? "stretch" : "center", gap: 4 }}>
          {!showLabels ? (
            <span className="admin-brand-mini" title="Transport Department">TD</span>
          ) : (
            <>
              <div className="between" style={{ width: "100%", gap: 6 }}>
                <PortalLogo style={{ width: "auto", maxHeight: 34 }} />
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
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#4863aa",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  textAlign: "center",
                  borderTop: "1px solid #efede7",
                  paddingTop: 4,
                }}
              >
                Transport Department
              </div>
            </>
          )}
        </div>

        <nav className="admin-nav">
          {TRANSPORT_NAV_ITEMS.map((item) => {
            const active = pathname === item.href || (item.href !== "/transport/students" && pathname.startsWith(`${item.href}/`));
            const badgeVal = item.alertBadge
              ? openAlertsCount
              : item.notifBadge
              ? unreadCount
              : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`admin-nav-link ${active ? "active" : ""}`}
                onClick={onCloseMobile}
                title={item.label}
                aria-current={active ? "page" : undefined}
              >
                <span className="admin-nav-icon" aria-hidden="true">{item.icon}</span>
                {showLabels && <span>{item.label}</span>}
                {showLabels && badgeVal > 0 && (
                  <span className="admin-nav-badge">{badgeVal}</span>
                )}
              </Link>
            );
          })}

          {showLabels && <div className="admin-nav-section-title">TRANSPORT ATTENDANCE</div>}
          {attendanceLinks("/transport/attendance").map(item => (
            <Link key={item.href} href={item.href} title={item.label} onClick={onCloseMobile}
              className={`admin-nav-link ${pathname === item.href ? "active" : ""}`}
              aria-current={pathname === item.href ? "page" : undefined}>
              <span className="admin-nav-icon" aria-hidden="true">{item.icon}</span>
              {showLabels && <span>{item.label}</span>}
            </Link>
          ))}
          <a href="/api/auth/logout" className="admin-nav-link logout" title="Logout">
            <span className="admin-nav-icon" aria-hidden="true">🚪</span>
            {showLabels && <span>Logout</span>}
          </a>
        </nav>

        {showLabels && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.08)", fontSize: 11, color: "#a9a6a0" }}>
            Premia Academy · Transport Department
          </div>
        )}
      </aside>
    </>
  );
}
