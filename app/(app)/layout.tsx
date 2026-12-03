import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { daysUntil, readDb } from "@/lib/db";
import { StaffShellClient } from "@/components/StaffShellClient";
import { ParentPortal } from "@/components/ParentPortal";
import { DriverPortal } from "@/components/DriverPortal";
import { isAnalysisSample } from "@/lib/transport/analysis-sample";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await currentProfile();
  if (!me) redirect("/login");

  if (me.role === "transport_supervisor") redirect("/external-transport");

  if (me.role === "transport_admin") {
    redirect("/transport/dashboard");
  }

  if (me.role === "parent") {
    return <ParentPortal />;
  }

  if (me.role === "driver") {
    return <DriverPortal />;
  }

  const db = (await readDb());
  const openAlerts = db.alerts.filter((a) => !a.acked_at);
  const sosAlerts = openAlerts.filter((a) => a.kind === "sos");
  const openComplaints = db.complaints.filter((c) => c.status !== "Resolved").length;
  const expiredOrSoon = db.vehicles.filter(
    (v) => daysUntil(v.fcExpiry) <= 30 || daysUntil(v.permitExpiry) <= 30 || daysUntil(v.extinguisherExpiry) <= 30
  ).length;

  const badges: Record<string, number> = {
    "/alerts": openAlerts.length,
    "/complaints": openComplaints,
    "/expiry": expiredOrSoon,
    "/students": db.students.filter((s) => s.active).length,
    "/fuel": db.jobs.filter((j) => j.status !== "Closed").length,
  };

  return (
    <StaffShellClient
      me={me}
      badges={badges}
      todayStudentCount={db.students.filter(student => student.active && !isAnalysisSample(student)).length}
      sosAlerts={sosAlerts.map((s) => ({ id: s.id, message: s.message, vehicleId: s.vehicleId }))}
    >
      {children}
    </StaffShellClient>
  );
}
