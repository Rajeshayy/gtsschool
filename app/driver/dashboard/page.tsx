import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { DriverPortal } from "@/components/DriverPortal";

export const dynamic = "force-dynamic";

export default async function DriverDashboardPage() {
  const me = await currentProfile();
  if (!me) redirect("/login");
  if (me.role !== "driver" && me.role !== "admin") redirect("/unauthorized");
  return <DriverPortal standalone={false} />;
}
