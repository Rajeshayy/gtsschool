import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { readDb } from "@/lib/db";
import { TRANSPORT_NOTIFICATION_CATEGORIES } from "@/lib/transport/helpers";
import { TransportLayoutClient } from "@/components/transport/TransportLayoutClient";

export const dynamic = "force-dynamic";

export default async function TransportLayout({ children }: { children: ReactNode }) {
  const me = await currentProfile();
  if (!me) {
    redirect("/login");
  }
  if (me.role !== "transport_admin" && me.role !== "admin") {
    redirect("/unauthorized");
  }

  const db = (await readDb());
  const initialUnreadCount = (db.notifications || []).filter(
    (n) => !n.read && (me.role === "admin" || TRANSPORT_NOTIFICATION_CATEGORIES.has(n.category))
  ).length;
  const initialOpenAlerts = db.alerts.filter(
    (a) => a.status !== "Resolved" && !a.acked_at
  ).length;

  return (
    <TransportLayoutClient
      userName={me.full_name}
      userRole={me.role}
      initialUnreadCount={initialUnreadCount}
      initialOpenAlerts={initialOpenAlerts}
    >
      {children}
    </TransportLayoutClient>
  );
}
