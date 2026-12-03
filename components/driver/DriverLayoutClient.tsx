"use client";

import { BackButton } from "@/components/BackButton";

import { PortalLogo } from "@/components/PortalLogo";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PortalFooter } from "../PortalFooter";

const DRIVER_NAV_ITEMS = [
  { label: "Dashboard", href: "/driver/dashboard", icon: "📊" },
  { label: "My Bus", href: "/driver/my-bus", icon: "🚌" },
  { label: "Repair Complaints", href: "/driver/repair-complaints", icon: "🔧" },
  { label: "My Route", href: "/driver/my-route", icon: "🗺️" },
  { label: "Trips", href: "/driver/trips", icon: "⏱️" },
  { label: "Student Attendance", href: "/driver/attendance", icon: "📋" },
  { label: "Notifications", href: "/driver/notifications", icon: "🔔" },
  { label: "Profile", href: "/driver/profile", icon: "👤" },
  { label: "Settings", href: "/driver/settings", icon: "⚙️" },
];

export function DriverLayoutClient({ children, userName }: { children: ReactNode; userName: string }) {
  const pathname = usePathname();
  const pageTitle = DRIVER_NAV_ITEMS.find(item => item.href === pathname)?.label ?? "Driver Portal";
  return <div className="portal-shell">
    <header className="portal-driver-header">
      <div className="portal-driver-inner">
        <div className="portal-driver-brand"><Link href="/driver/dashboard"><PortalLogo /></Link><span className="chip live">Driver Portal</span></div>
        <div className="portal-driver-profile"><strong>{userName}</strong><a href="/api/auth/logout" className="btn sm danger">Sign out</a></div>
      </div>
      <nav className="portal-tabs" aria-label="Driver portal">
        {DRIVER_NAV_ITEMS.map(item => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}>
          <span aria-hidden="true">{item.icon}</span>{item.label}
        </Link>)}
      </nav>
    </header>
    <main className="portal-driver-main portal-enter" key={pathname}>
      <div className="page-title-row portal-driver-title">
        <BackButton />
        <h1>{pageTitle}</h1>
      </div>
      {children}
    </main>
    <PortalFooter area="Driver Portal" />
  </div>;
}
