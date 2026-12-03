import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { readDb } from "@/lib/db";
import { AdminLayoutClient } from "@/components/admin/AdminLayoutClient";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await currentProfile();
  if (!me) {
    redirect("/login");
  }
  if (me.role !== "admin") {
    redirect("/unauthorized");
  }

  const db = (await readDb());
  const initialUnreadCount = (db.notifications || []).filter((n) => !n.read).length;
  const initialOpenAlerts = (db.alerts || []).filter((a) => a.status !== "Resolved" && !a.acked_at).length;

  return (
    <AdminLayoutClient
      adminName={me.full_name}
      initialUnreadCount={initialUnreadCount}
      initialOpenAlerts={initialOpenAlerts}
    >
      {children}
    </AdminLayoutClient>
  );
}
