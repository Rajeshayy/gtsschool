"use client";

import { BackButton } from "@/components/BackButton";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { Role } from "@/lib/db/types";
import { TRANSPORT_NAV_ITEMS } from "./TransportSidebar";

export function TransportNavbar({
  userName,
  userRole,
  unreadCount,
  onToggleSidebar,
}: {
  userName: string;
  userRole: Role;
  unreadCount: number;
  onToggleSidebar: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  const currentNav = TRANSPORT_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  const pageTitle = currentNav?.label || "Transport Department";

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = quickQuery.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    if (lower.startsWith("rt-") || lower.includes("route")) {
      router.push(`/transport/routes?q=${encodeURIComponent(q)}`);
    } else if (lower.startsWith("drv") || lower.includes("driver")) {
      router.push(`/transport/drivers?q=${encodeURIComponent(q)}`);
    } else if (lower.startsWith("pa-") || lower.includes("student")) {
      router.push(`/transport/students?q=${encodeURIComponent(q)}`);
    } else {
      router.push(`/transport/buses?q=${encodeURIComponent(q)}`);
    }
  }

  const initial = (userName.trim()[0] || "T").toUpperCase();
  const roleLabel = userRole === "admin" ? "Super Admin" : "Transport Admin";

  return (
    <header className="admin-navbar">
      <div className="admin-navbar-left">
        <button
          type="button"
          className="admin-toggle-btn"
          onClick={onToggleSidebar}
          aria-label="Toggle transport sidebar"
          title="Toggle sidebar"
        >
          ☰
        </button>
        <div className="page-title-row">
          <BackButton />
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <h1 className="admin-page-title">{pageTitle}</h1>
            <span className="chip" style={{ fontSize: 11, fontWeight: 700, color: "#4863aa", borderColor: "#c7d2fe", background: "#eef2ff" }}>
              Transport Department
            </span>
          </div>
        </div>
      </div>

      <div className="admin-navbar-right">
        <form onSubmit={handleQuickSearch} style={{ display: "flex", alignItems: "center" }}>
          <input
            type="search"
            aria-label="Search buses, routes, drivers"
            placeholder="Search bus, route, driver..."
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            style={{
              width: 195,
              padding: "6px 10px",
              fontSize: 12.5,
              borderRadius: 999,
              border: "1px solid #d9d6ce",
              background: "#faf9f6",
            }}
          />
        </form>

        <Link
          href="/transport/notifications"
          className="admin-bell-link"
          aria-label="Transport Notifications"
          title="Transport Notifications"
        >
          <span aria-hidden="true">🔔</span>
          {unreadCount > 0 && <span className="admin-bell-count">{unreadCount}</span>}
        </Link>

        <div className="admin-profile-wrap" ref={wrapRef}>
          <button
            type="button"
            className="admin-profile-btn"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <span className="admin-avatar">{initial}</span>
            <span className="admin-profile-meta">
              <span className="admin-profile-name">{userName}</span>
              <span className="admin-profile-role">{roleLabel}</span>
            </span>
            <span style={{ fontSize: 11, color: "#6b6861" }}>▾</span>
          </button>

          {menuOpen && (
            <div className="admin-dropdown" role="menu">
              <Link href="/transport/settings" role="menuitem" onClick={() => setMenuOpen(false)}>
                ⚙️ Transport Settings
              </Link>
              <Link href="/transport/notifications" role="menuitem" onClick={() => setMenuOpen(false)}>
                🔔 Notifications ({unreadCount})
              </Link>
              <Link href="/transport/alerts" role="menuitem" onClick={() => setMenuOpen(false)}>
                ⚠️ Alerts & Incidents
              </Link>
              <Link href="/transport/reports" role="menuitem" onClick={() => setMenuOpen(false)}>
                📊 Transport Reports
              </Link>
              {userRole === "admin" && (
                <Link href="/admin/dashboard" role="menuitem" onClick={() => setMenuOpen(false)}>
                  🛡️ Super Admin Portal
                </Link>
              )}
              <hr style={{ border: "none", borderTop: "1px solid #efede7", margin: "4px 0" }} />
              <a href="/api/auth/logout" className="danger" role="menuitem">
                🚪 Logout
              </a>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
