import { notFound, redirect } from "next/navigation";

export default async function Page({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (!["dashboard", "driver", "student", "teacher", "teachers", "reports"].includes(view)) notFound();
  redirect(`/transport/attendance/${view}`);
}