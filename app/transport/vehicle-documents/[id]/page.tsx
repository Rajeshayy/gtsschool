import { VehicleDocumentDetail } from "@/components/transport/vehicle-documents/VehicleDocumentDetail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VehicleDocumentDetail key={id} vehicleId={id} />;
}
