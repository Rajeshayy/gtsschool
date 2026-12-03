"use client";
import { useState, useEffect, useCallback, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PortalFooter } from "../PortalFooter";
import type { Role } from "@/lib/db/types";
import { TransportSidebar } from "./TransportSidebar";
import { TransportNavbar } from "./TransportNavbar";
import { AdminSidebar } from "../admin/AdminSidebar";
import "../admin/admin.css";

export function TransportLayoutClient({
  userName,
  userRole,
  initialUnreadCount,
  initialOpenAlerts,
  children,
}: {
  userName: string;
  userRole: Role;
  initialUnreadCount: number;
  initialOpenAlerts: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [openAlertsCount, setOpenAlertsCount] = useState(initialOpenAlerts);

  const refreshCounts = useCallback(async () => {
    try {
      const [ntfRes, dshRes] = await Promise.all([
        fetch("/api/transport/notifications", { cache: "no-store" }),
        fetch("/api/transport/dashboard", { cache: "no-store" }),
      ]);
      if (ntfRes.ok) {
        const d = await ntfRes.json();
        if (typeof d.unreadCount === "number") setUnreadCount(d.unreadCount);
      }
      if (dshRes.ok) {
        const d = await dshRes.json();
        if (typeof d.stats?.activeAlerts === "number") {
          setOpenAlertsCount(d.stats.activeAlerts);
        }
      }
    } catch {
      // keep existing badge values
    }
  }, []);

  useEffect(() => {
    const handler = () => {
      void refreshCounts();
    };
    window.addEventListener("premia-transport-updated", handler);
    return () => window.removeEventListener("premia-transport-updated", handler);
  }, [refreshCounts]);

  function handleToggleSidebar() {
    if (typeof window !== "undefined" && window.innerWidth <= 900) {
      setMobileOpen((prev) => !prev);
    } else {
      setCollapsed((prev) => !prev);
    }
  }

  return (
    <div className="admin-shell">
      {userRole === "admin" ? (
        <AdminSidebar
          collapsed={collapsed}
          mobileOpen={mobileOpen}
          unreadCount={unreadCount}
          openAlertsCount={openAlertsCount}
          onCloseMobile={() => setMobileOpen(false)}
          onToggleCollapse={() => setCollapsed(false)}
        />
      ) : (
        <TransportSidebar
          collapsed={collapsed}
          mobileOpen={mobileOpen}
          unreadCount={unreadCount}
          openAlertsCount={openAlertsCount}
          onCloseMobile={() => setMobileOpen(false)}
        />
      )}

      <div className="admin-main-col">
        <TransportNavbar
          userName={userName}
          userRole={userRole}
          unreadCount={unreadCount}
          onToggleSidebar={handleToggleSidebar}
        />

        <main className="admin-content portal-enter" key={pathname}>{children}</main>
        <PortalFooter area="Transport Department" />
      </div>
    </div>
  );
}
