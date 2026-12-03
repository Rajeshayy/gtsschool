import { PortalLogo } from "@/components/PortalLogo";
import type { ReactNode } from "react";
import Link from "next/link";
import { PortalFooter } from "@/components/PortalFooter";

export function AuthFrame({ active, children }: { active: "login"; children: ReactNode }) {
  return <div className="auth-frame">
    <header className="auth-topbar">
      <div className="auth-topbar-inner">
        <Link href="/login" className="auth-wordmark" aria-label="The Premia Academy login">
          <PortalLogo />
        </Link>
        <nav className="auth-nav" aria-label="Account">
          <Link href="/login" aria-current={active === "login" ? "page" : undefined}>Sign In</Link>
        </nav>
      </div>
    </header>
    {children}
    <PortalFooter />
  </div>;
}
