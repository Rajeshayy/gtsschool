import { PortalLogo } from "@/components/PortalLogo";
import { BackButton } from "@/components/BackButton";
import Link from "next/link";
import { currentProfile, type Role } from "@/lib/supabase/server";
import { PortalFooter } from "@/components/PortalFooter";

export const dynamic = "force-dynamic";

function dashboardPathFor(role?: Role): string {
  switch (role) {
    case "admin":
      return "/admin/dashboard";
    case "transport_supervisor":
      return "/external-transport";
    case "transport_admin":
      return "/transport/dashboard";
    case "driver":
      return "/driver/dashboard";
    case "parent":
      return "/parent/dashboard";
    default:
      return "/today";
  }
}

export default async function UnauthorizedPage() {
  const me = await currentProfile();
  const homeHref = me ? dashboardPathFor(me.role) : "/login";

  return (
    <div className="portal-shell">
      <main className="portal-status portal-enter">
        <section className="panel">
          <PortalLogo />
          <span className="chip bad">403</span>
          <div className="page-title-row">
            <BackButton />
            <h1>Access restricted</h1>
          </div>
          <p className="sub">
            You do not have permission to access this portal module.
            {me && ` Signed in as ${me.full_name}.`}
          </p>
          <div className="row">
            <Link href={homeHref} className="btn pri">{me ? "Go to my dashboard" : "Sign in"}</Link>
            {me && <a href="/api/auth/logout" className="btn">Sign out</a>}
          </div>
        </section>
      </main>
      <PortalFooter />
    </div>
  );
}
