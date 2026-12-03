import { requireTransportWorkspaceAccess } from "@/lib/transport/supervisor";
import { RepairComplaints } from "@/components/RepairComplaints";

export default async function SupervisorRepairComplaintsPage() {
  await requireTransportWorkspaceAccess();
  return <RepairComplaints canUpdate />;
}
