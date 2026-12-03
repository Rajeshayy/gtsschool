import { requireTransportWorkspaceAccess } from "@/lib/transport/supervisor";
import { ExternalTransportStudents } from "@/components/ExternalTransportStudents";

export default async function SupervisorStudentDirectoryPage() {
  await requireTransportWorkspaceAccess();
  return <ExternalTransportStudents />;
}
