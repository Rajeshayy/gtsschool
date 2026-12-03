import { PortalLogo } from "@/components/PortalLogo";
import { BackButton } from "@/components/BackButton";
import Link from "next/link";
import { PortalFooter } from "@/components/PortalFooter";

export default function NotFound() {
  return <div className="portal-shell">
    <main className="portal-status portal-enter">
      <section className="panel">
        <PortalLogo />
        <span className="chip live">404</span>
        <div className="page-title-row">
          <BackButton />
          <h1>Page not found</h1>
        </div>
        <p className="sub">This page may have moved. Return to the portal to continue.</p>
        <div className="row"><Link href="/today" className="btn pri">Return to portal</Link></div>
      </section>
    </main>
    <PortalFooter />
  </div>;
}
