"use client";

import { BackButton } from "@/components/BackButton";
import { PortalLogo } from "@/components/PortalLogo";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PortalFooter } from "./PortalFooter";
import { NAV } from "@/lib/nav";
import type { Role } from "@/lib/supabase/server";
import { AiCopilotDrawer } from "./AiCopilotDrawer";

export function StaffShellClient({
  me,
  badges = {},
  todayStudentCount,
  sosAlerts = [],
  children,
}: {
  me: { id: string; full_name: string; role: Role; school_id: string };
  badges?: Record<string, number>;
  todayStudentCount?: number;
  sosAlerts?: { id: string; message: string; vehicleId?: string }[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [aiOpen, setAiOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const items = NAV.filter((n) => !n.adminOnly || me.role === "admin");
  const sections: ("Operations" | "Fleet" | "Setup")[] = ["Operations", "Fleet", "Setup"];
  const currentItem = items.find((n) => n.href === pathname) || { label: "School transport" };

  async function resolveSos(vehicleId?: string) {
    await fetch("/api/notices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ack_panic", vehicleId }),
    });
    window.location.reload();
  }

  return (
    <div className="shell">
      <aside className="side">
        <div className="staff-side-head">
          <div className="staff-brand"><PortalLogo /></div>
          <button type="button" className="btn sm staff-menu-toggle" aria-expanded={menuOpen} aria-controls="staff-navigation"
            onClick={() => setMenuOpen(open => !open)}>{menuOpen ? "Close menu" : "Menu"}</button>
        </div>
        <div style={{ fontSize: 12, color: "#a9a6a0", padding: "4px 10px 10px", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <b style={{ color: "#fff", display: "block" }}>{me.full_name}</b>
          <span>{me.role === "admin" ? "School admin · full access" : "Transport manager · operations"}</span>
        </div>

        <nav id="staff-navigation" aria-label="School operations" className="staff-navigation" data-open={menuOpen}>
          {sections.map((sec) => {
            const secItems = items.filter((i) => i.section === sec);
            if (secItems.length === 0) return null;
            return (
              <div key={sec}>
                <div className="nav-sec">{sec}</div>
                {secItems.map((n) => {
                  const isActive = pathname === n.href;
                  const count = pathname === "/today" && n.href === "/students"
                    ? todayStudentCount ?? badges[n.href] ?? 0
                    : badges[n.href] ?? 0;
                  const isRed = ["/alerts", "/complaints", "/expiry", "/checks", "/rfid"].includes(n.href);
                  return (
                    <Link key={n.href} href={n.href} aria-current={isActive ? "page" : undefined} onClick={() => setMenuOpen(false)}>
                      <span>{n.label}</span>
                      {count > 0 && <span className={`nav-cnt ${isRed ? "red" : ""}`}>{count}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
          <a
            href="/api/auth/logout"
            style={{ marginTop: 14, borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 12, color: "#fca5a5" }}
          >
            Sign out
          </a>
        </nav>

        <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.08)", fontSize: 11.5, color: "#a9a6a0" }}>
          <div className="row" style={{ gap: 8 }}>
            <PortalLogo mark="operator" alt="GTS" style={{ width: "auto", height: 22, background: "#fff", borderRadius: 4, padding: 2 }} />
            <span>Operated by <b style={{ color: "#fff" }}>GTS LLP</b></span>
          </div>
        </div>
      </aside>

      <div className="maincol">
        <header className="topbar">
          <div className="page-title-row">
            <BackButton />
            <div>
              <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                {me.role === "admin" ? "School admin · full access" : "Transport manager · operations"}
              </div>
              <b style={{ fontSize: 16 }}>{currentItem.label}</b>
            </div>
          </div>

          <div className="row">
            <span className="chip live">{me.role === "admin" ? "School Admin" : "Transport Manager"}</span>
            <button type="button" className="btn aibtn" onClick={() => setAiOpen(true)}>
              ✦ Ask GTS AI
            </button>
          </div>
        </header>

        <main className="portal-enter" key={pathname}>
          {sosAlerts.map((sos) => (
            <div key={sos.id} className="sos-banner">
              <div>
                <b>EMERGENCY SOS:</b> {sos.message}
              </div>
              <button type="button" className="btn sm" onClick={() => resolveSos(sos.vehicleId)}>
                Mark SOS handled
              </button>
            </div>
          ))}
          {children}
        </main>
        <PortalFooter area="School Operations" />
      </div>

      <AiCopilotDrawer open={aiOpen} onClose={() => setAiOpen(false)} mode="staff" />
    </div>
  );
}
