import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { DriverLayoutClient } from "@/components/driver/DriverLayoutClient";

export const dynamic = "force-dynamic";

export default async function DriverLayout({ children }: { children: ReactNode }) {
  const me = await currentProfile();
  if (!me) {
    redirect("/login");
  }
  if (me.role !== "driver" && me.role !== "admin") {
    redirect("/unauthorized");
  }

  return (
    <DriverLayoutClient userName={me.full_name}>
      {children}
    </DriverLayoutClient>
  );
}
