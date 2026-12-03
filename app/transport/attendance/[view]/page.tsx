import { notFound } from "next/navigation";
import { AttendanceWorkspace } from "@/components/attendance/AttendanceWorkspace";
import { todayIST } from "@/lib/db";

export default async function Page({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (!["dashboard", "driver", "student", "teacher", "teachers", "reports"].includes(view)) notFound();
  return <AttendanceWorkspace key={view} view={view} today={todayIST()} transport />;
}
