import { requireTransportWorkspaceAccess } from "@/lib/transport/supervisor";
import { VehicleRepairs } from "@/components/VehicleRepairs";

export default async function SupervisorVehicleRepairPage() {
  await requireTransportWorkspaceAccess();
  return <VehicleRepairs />;
}
