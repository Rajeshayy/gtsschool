import { VehicleDocumentsDirectory } from "@/components/transport/vehicle-documents/VehicleDocumentsDirectory";
import { filterKeys } from "@/lib/transport/vehicle-documents";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const initialFilters = Object.fromEntries(filterKeys.flatMap(key => typeof query[key] === "string" ? [[key, query[key]]] : []));
  return <VehicleDocumentsDirectory initialFilters={initialFilters} />;
}
