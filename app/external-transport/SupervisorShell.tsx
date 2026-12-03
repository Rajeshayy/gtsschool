"use client";

import { BackButton } from "@/components/BackButton";

import { PortalLogo } from "@/components/PortalLogo";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PortalFooter } from "@/components/PortalFooter";
import { SUPERVISOR_HOME, SUPERVISOR_NAV } from "@/lib/transport/supervisor-navigation";
import styles from "./supervisor.module.css";

export function SupervisorShell({ userName, returnTo, children }: {
  userName: string;
  returnTo?: { href: string; label: string };
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const selected = SUPERVISOR_NAV.find(item => item.href === pathname);
  const initials = userName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();

  async function logout() {
    setError("");
    setSigningOut(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      window.location.assign("/login");
    } catch {
      setError("Unable to sign out. Please try again.");
      setSigningOut(false);
    }
  }

  return <div className={styles.shell}>
    <a className={styles.skip} href="#supervisor-content">Skip to content</a>
    <aside className={styles.sidebar}>
      <div className={styles.sideHeader}>
        <Link href={SUPERVISOR_HOME} className={styles.brand} onClick={() => setMenuOpen(false)}>
          <PortalLogo />
          <span>Transport Supervisor</span>
        </Link>
        <button type="button" className={styles.menuToggle} aria-expanded={menuOpen} aria-controls="supervisor-nav"
          onClick={() => setMenuOpen(value => !value)}>{menuOpen ? "Close menu" : "Menu"} <span aria-hidden="true">{menuOpen ? "×" : "☰"}</span></button>
      </div>
      <nav id="supervisor-nav" className={styles.nav} data-open={menuOpen} aria-label="Transport Supervisor"
        onKeyDown={event => { if (event.key === "Escape") setMenuOpen(false); }}>
        {["Workspace", "Records"].map(group => <div key={group} className={styles.navGroup}>
          <span className={styles.navLabel}>{group}</span>
          {SUPERVISOR_NAV.filter(item => item.group === group).map(item => (
            <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}
              onClick={() => setMenuOpen(false)}>
              <span className={styles.navIcon} aria-hidden="true">{item.icon}</span>{item.label}
            </Link>
          ))}
        </div>)}
        {returnTo && <Link href={returnTo.href}>
          <span className={styles.navIcon} aria-hidden="true">←</span>{returnTo.label}
        </Link>}
        <button type="button" className={styles.logout} disabled={signingOut} onClick={() => void logout()}>
          <span className={styles.navIcon} aria-hidden="true">↪</span>{signingOut ? "Signing out…" : "Sign out"}
        </button>
        {error && <p className={styles.logoutError} role="alert">{error}</p>}
      </nav>
    </aside>
    <div className={styles.mainColumn}>
      <header className={styles.topbar}>
        <div className="page-title-row">
          <BackButton />
          <span className={styles.crumb}>Transport <span aria-hidden="true">/</span> <strong>{selected?.label || "Supervisor"}</strong></span>
        </div>
        <div className={styles.profile}><span className={styles.avatar} aria-hidden="true">{initials}</span><span>{userName}</span></div>
      </header>
      <main id="supervisor-content" className={`${styles.content} portal-enter`} key={pathname}>{children}</main>
      <PortalFooter area="Supervisor Workspace" />
    </div>
  </div>;
}
