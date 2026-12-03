import { RepairComplaints } from "@/components/RepairComplaints";
import { currentProfile } from "@/lib/supabase/server";

export default async function DriverRepairComplaintsPage() {
  const profile = await currentProfile();
  return <RepairComplaints canSubmit={profile?.role === "driver"} canUpdate={profile?.role === "admin"} />;
}
