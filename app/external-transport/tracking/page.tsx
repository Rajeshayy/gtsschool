import { LiveTracking } from "@/components/transport/LiveTracking";
import { requireTransportWorkspaceAccess } from "@/lib/transport/supervisor";

export default async function SupervisorTrackingPage() {
  await requireTransportWorkspaceAccess();
  return <LiveTracking />;
}
