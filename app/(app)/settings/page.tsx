import { currentProfile } from "@/lib/supabase/server";
import { readDb } from "@/lib/db";
import { SettingsClient } from "@/components/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const me = await currentProfile();
  if (me?.role !== "admin") {
    return (
      <section className="panel">
        <h1>Access denied</h1>
        <p>Only the School admin can view or modify school profile and alert settings.</p>
      </section>
    );
  }

  const db = (await readDb());
  return <SettingsClient initialSchool={db.school} />;
}
