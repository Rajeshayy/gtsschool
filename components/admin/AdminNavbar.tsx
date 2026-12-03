"use client";

import { BackButton } from "@/components/BackButton";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADMIN_NAV_ITEMS } from "./AdminSidebar";

export function AdminNavbar({
  adminName,
  unreadCount,
  onToggleSidebar,
}: {
  adminName: string;
  unreadCount: number;
  onToggleSidebar: () => void;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const currentNav = ADMIN_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  const pageTitle = currentNav?.label || "Admin Portal";

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const initial = (adminName.trim()[0] || "A").toUpperCase();

  return (
    <header className="admin-navbar">
      <div className="admin-navbar-left">
        <button
          type="button"
          className="admin-toggle-btn"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation sidebar"
          title="Toggle sidebar"
        >
          ☰
        </button>
        <div className="page-title-row">
          <BackButton />
          <h1 className="admin-page-title">{pageTitle}</h1>
        </div>
      </div>

      <div className="admin-navbar-right">
        <Link
          href="/admin/notifications"
          className="admin-bell-link"
          aria-label="Notifications"
          title="View notifications"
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
              <span className="admin-profile-name">{adminName}</span>
              <span className="admin-profile-role">Administrator</span>
            </span>
            <span style={{ fontSize: 11, color: "#6b6861" }}>▾</span>
          </button>

          {menuOpen && (
            <div className="admin-dropdown" role="menu">
              <Link href="/admin/settings" role="menuitem" onClick={() => setMenuOpen(false)}>
                ⚙️ Admin Settings
              </Link>
              <Link href="/admin/notifications" role="menuitem" onClick={() => setMenuOpen(false)}>
                🔔 Notifications ({unreadCount})
              </Link>
              <Link href="/admin/reports" role="menuitem" onClick={() => setMenuOpen(false)}>
                📊 Reports
              </Link>
              <Link href="/today" role="menuitem" onClick={() => setMenuOpen(false)}>
                🚌 Transport Ops View
              </Link>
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
