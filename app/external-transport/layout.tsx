import type { ReactNode } from "react";
import { requireTransportWorkspaceAccess } from "@/lib/transport/supervisor";
import { SupervisorShell } from "./SupervisorShell";

export const dynamic = "force-dynamic";

export default async function SupervisorLayout({ children }: { children: ReactNode }) {
  const profile = await requireTransportWorkspaceAccess();
  const returnTo = profile.role === "admin" ? { href: "/admin/dashboard", label: "Super Admin dashboard" }
    : profile.role === "transport_admin" ? { href: "/transport/dashboard", label: "Transport Admin dashboard" }
    : undefined;
  return <SupervisorShell userName={profile.full_name} returnTo={returnTo}>{children}</SupervisorShell>;
}
