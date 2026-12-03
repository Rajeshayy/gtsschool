"use client";
import { useCallback, useEffect, useState } from "react";
import type { Role, VehicleRecord } from "@/lib/db/types";

interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  phone: string | null;
  vehicleId: string | null;
  active: boolean;
  createdAt: string;
}

const ROLE_LABEL: Record<Role, string> = {
  admin: "Super admin",
  transport_supervisor: "Transport Supervisor",
  transport_admin: "Transport admin",
  ops: "Transport manager",
  driver: "Driver / attendant",
  parent: "Parent",
};

export function PeopleClient({ initialUsers, vehicles }: { initialUsers: SafeUser[]; vehicles: VehicleRecord[] }) {
  const [users, setUsers] = useState<SafeUser[]>(initialUsers);
  const [addOpen, setAddOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("driver");
  const [phone, setPhone] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch("/api/people", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setUsers(json.users || []);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email, password, role, phone: phone || null, vehicleId: vehicleId || null }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Failed to create account");
    setAddOpen(false);
    setFullName("");
    setEmail("");
    setPassword("");
    setPhone("");
    notify(`Created ${ROLE_LABEL[role]} account for ${json.user.fullName}`);
    await reload();
  }

  async function updateUserField(userId: string, patch: Record<string, unknown>) {
    const res = await fetch("/api/people", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...patch }),
    });
    if (res.ok) {
      notify("Access updated");
      await reload();
    }
  }

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>People &amp; access</h1>
          <p className="sub">School Admin only · manage roles, bus links for drivers, parent mobile links &amp; account status</p>
        </div>
        <button type="button" className="btn pri" onClick={() => setAddOpen(true)}>+ Add person / account</button>
      </div>

      <section className="panel">
        <table>
          <thead>
            <tr><th>Name &amp; Email</th><th>Phone</th><th>Role</th><th>Assigned Bus</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <b>{u.fullName}</b>
                  <div className="muted" style={{ fontSize: 12 }}>{u.email}</div>
                </td>
                <td>{u.phone || "—"}</td>
                <td>
                  <select
                    aria-label={`Role for ${u.fullName}`}
                    value={u.role}
                    onChange={(e) => updateUserField(u.id, { role: e.target.value })}
                    style={{ padding: "4px 8px" }}
                  >
                    <option value="admin">Super admin</option>
                    <option value="transport_admin">Transport admin</option>
                    <option value="transport_supervisor">Transport Supervisor</option>
                    <option value="ops">Transport manager</option>
                    <option value="driver">Driver / attendant</option>
                    <option value="parent">Parent</option>
                  </select>
                </td>
                <td>
                  {u.role === "driver" ? (
                    <select
                      value={u.vehicleId || ""}
                      onChange={(e) => updateUserField(u.id, { vehicleId: e.target.value || null })}
                      style={{ padding: "4px 8px" }}
                    >
                      <option value="">Unlinked</option>
                      {vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo}</option>)}
                    </select>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  <span className={`chip ${u.active ? "ok" : ""}`}>{u.active ? "Active" : "Off"}</span>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => updateUserField(u.id, { active: !u.active })}
                  >
                    {u.active ? "Deactivate" : "Activate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {addOpen && (
        <div className="modal-bg" onClick={() => setAddOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Create user account</h2>
            <form onSubmit={createAccount} style={{ display: "grid", gap: 10 }}>
              <input placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              <input type="email" placeholder="Email Address" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <input type="password" placeholder="Temporary Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="parent">Parent</option>
                <option value="driver">Driver / attendant</option>
                <option value="transport_admin">Transport admin</option>
                <option value="transport_supervisor">Transport Supervisor</option>
                <option value="ops">Transport manager</option>
                <option value="admin">Super admin</option>
              </select>
              <input placeholder="10-digit mobile number (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
              {role === "driver" && (
                <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                  <option value="">Assign bus (optional)…</option>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo}</option>)}
                </select>
              )}
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Create account</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
