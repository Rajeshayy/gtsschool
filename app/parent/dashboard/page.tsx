import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { ParentPortal } from "@/components/ParentPortal";

export const dynamic = "force-dynamic";

export default async function ParentDashboardPage() {
  const me = await currentProfile();
  if (!me) redirect("/login");
  if (me.role !== "parent" && me.role !== "admin") redirect("/unauthorized");
  return <ParentPortal />;
}
