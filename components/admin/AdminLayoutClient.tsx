"use client";
import { useState, useEffect, useCallback, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PortalFooter } from "../PortalFooter";
import { AdminSidebar } from "./AdminSidebar";
import { AdminNavbar } from "./AdminNavbar";
import "./admin.css";

export function AdminLayoutClient({
  adminName,
  initialUnreadCount,
  initialOpenAlerts = 0,
  children,
}: {
  adminName: string;
  initialUnreadCount: number;
  initialOpenAlerts?: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [openAlertsCount, setOpenAlertsCount] = useState(initialOpenAlerts);

  const refreshBadges = useCallback(async () => {
    try {
      const [notifRes, dshRes] = await Promise.all([
        fetch("/api/admin/notifications", { cache: "no-store" }),
        fetch("/api/admin/dashboard", { cache: "no-store" }),
      ]);
      if (notifRes.ok) {
        const data = await notifRes.json();
        if (typeof data.unreadCount === "number") setUnreadCount(data.unreadCount);
      }
      if (dshRes.ok) {
        const dshData = await dshRes.json();
        if (typeof dshData.stats?.openAlerts === "number") {
          setOpenAlertsCount(dshData.stats.openAlerts);
        }
      }
    } catch {
      // keep existing badge counts
    }
  }, []);

  useEffect(() => {
    const handler = () => {
      void refreshBadges();
    };
    window.addEventListener("premia-admin-notifications-updated", handler);
    window.addEventListener("premia-transport-updated", handler);
    return () => {
      window.removeEventListener("premia-admin-notifications-updated", handler);
      window.removeEventListener("premia-transport-updated", handler);
    };
  }, [refreshBadges]);

  function handleToggleSidebar() {
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      setMobileOpen((prev) => !prev);
    } else {
      setCollapsed((prev) => !prev);
    }
  }

  return (
    <div className="admin-shell">
      <AdminSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        unreadCount={unreadCount}
        openAlertsCount={openAlertsCount}
        onCloseMobile={() => setMobileOpen(false)}
        onToggleCollapse={() => setCollapsed(false)}
      />

      <div className="admin-main-col">
        <AdminNavbar
          adminName={adminName}
          unreadCount={unreadCount}
          onToggleSidebar={handleToggleSidebar}
        />

        <main className="admin-content portal-enter" key={pathname}>{children}</main>
        <PortalFooter area="Super Admin Portal" />
      </div>
    </div>
  );
}
