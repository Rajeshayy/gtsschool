import { currentProfile } from "@/lib/supabase/server";
import { readDb } from "@/lib/db";
import { PeopleClient } from "@/components/PeopleClient";

export const dynamic = "force-dynamic";

/** People & access — School admin only. The server refuses changes from anyone else as well. */
export default async function People() {
  const me = await currentProfile();
  if (me?.role !== "admin") {
    return (
      <section className="panel">
        <h1>Access denied</h1>
        <p>Only the School admin can manage people and access.</p>
      </section>
    );
  }

  const db = (await readDb());
  const safeUsers = db.users.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    phone: u.phone ?? null,
    vehicleId: u.vehicleId ?? null,
    active: u.active,
    createdAt: u.createdAt,
  }));

  return <PeopleClient initialUsers={safeUsers} vehicles={db.vehicles} />;
}
