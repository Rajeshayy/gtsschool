"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  role: "admin" | "transport_admin" | "transport_supervisor" | "ops" | "driver" | "parent";
  phone: string | null;
  vehicleId: string | null;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

const ROLE_LABELS: Record<AdminUser["role"], string> = {
  admin: "Super Admin",
  transport_supervisor: "Transport Supervisor",
  transport_admin: "Transport Admin",
  ops: "Transport Manager",
  driver: "Driver",
  parent: "Parent",
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [viewUser, setViewUser] = useState<AdminUser | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "parent" as AdminUser["role"],
    phone: "",
    active: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("q", search.trim());
      if (roleFilter !== "all") qs.set("role", roleFilter);
      const res = await fetch(`/api/users?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load users");
      setUsers(data.users || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({ fullName: "", email: "", password: "", role: "parent", phone: "", active: true });
    setModalOpen(true);
    setError(null);
  }

  function openEdit(u: AdminUser) {
    setEditing(u);
    setForm({
      fullName: u.fullName,
      email: u.email,
      password: "",
      role: u.role,
      phone: u.phone || "",
      active: u.active,
    });
    setModalOpen(true);
    setError(null);
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const url = editing ? `/api/users/${editing.id}` : "/api/users";
      const method = editing ? "PUT" : "POST";
      const payload = editing
        ? {
            fullName: form.fullName,
            email: form.email,
            role: form.role,
            phone: form.phone,
            active: form.active,
            ...(form.password ? { password: form.password } : {}),
          }
        : form;

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save user");

      setNotice(data.message || "User saved");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save user");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u: AdminUser) {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/users/${u.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !u.active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action blocked");
      setNotice(data.message || "User status updated");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update status");
    }
  }

  async function deleteUser(u: AdminUser) {
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/users/${u.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cannot delete user");
      setNotice(data.message || "User deleted");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete user");
    }
  }

  const columns: TableColumn<AdminUser>[] = [
    {
      key: "fullName",
      label: "User",
      render: (u) => (
        <div>
          <b>{u.fullName}</b>
          <div className="muted" style={{ fontSize: 12 }}>{u.email}</div>
        </div>
      ),
    },
    {
      key: "role",
      label: "Role",
      render: (u) => <span className="chip">{ROLE_LABELS[u.role] || u.role}</span>,
    },
    {
      key: "phone",
      label: "Phone",
      render: (u) => u.phone || "—",
    },
    {
      key: "active",
      label: "Status",
      render: (u) => (
        <span className={`chip ${u.active ? "ok" : "bad"}`}>
          {u.active ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (u) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => setViewUser(u)}>View</button>
          <button type="button" className="btn sm" onClick={() => openEdit(u)}>Edit</button>
          <button type="button" className="btn sm" onClick={() => void toggleActive(u)}>
            {u.active ? "Deactivate" : "Activate"}
          </button>
          <button type="button" className="btn sm danger" onClick={() => void deleteUser(u)}>
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>User Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Manage Admin, Transport Manager, Driver, and Parent portal accounts.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openCreate}>
          + Create User
        </button>
      </div>

      {error && (
        <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>
          {notice}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={users}
        rowKey={(u) => u.id}
        loading={loading}
        emptyText="No users match the selected filter."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by name, email, or phone..."
        toolbarRight={
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Roles</option>
            <option value="admin">Super Admin</option>
            <option value="transport_admin">Transport Admin</option>
            <option value="transport_supervisor">Transport Supervisor</option>
            <option value="ops">Transport Manager</option>
            <option value="driver">Driver</option>
            <option value="parent">Parent</option>
          </select>
        }
      />

      {viewUser && (
        <div className="modal-bg" onClick={() => setViewUser(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>User Details</h3>
              <button type="button" className="btn sm" onClick={() => setViewUser(null)}>✕</button>
            </div>
            <div className="stack" style={{ gap: 8, fontSize: 14 }}>
              <div><b>Full Name:</b> {viewUser.fullName}</div>
              <div><b>Email:</b> {viewUser.email}</div>
              <div><b>Role:</b> {ROLE_LABELS[viewUser.role]}</div>
              <div><b>Phone:</b> {viewUser.phone || "—"}</div>
              <div><b>Status:</b> {viewUser.active ? "Active" : "Inactive"}</div>
              <div><b>Created:</b> {new Date(viewUser.createdAt).toLocaleString("en-IN")}</div>
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{editing ? "Edit User" : "Create User"}</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={saveForm} className="admin-form-grid">
              <div className="admin-field">
                <label>Full Name *</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                />
              </div>
              <div className="admin-field">
                <label>Email Address *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="admin-field">
                <label>Role *</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as AdminUser["role"] })}
                >
                  <option value="admin">Super Admin</option>
                  <option value="transport_admin">Transport Admin</option>
                  <option value="transport_supervisor">Transport Supervisor</option>
                  <option value="ops">Transport Manager</option>
                  <option value="driver">Driver</option>
                  <option value="parent">Parent</option>
                </select>
              </div>
              <div className="admin-field">
                <label>Phone Number</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 98..."
                />
              </div>
              <div className="admin-field full">
                <label>{editing ? "New Password (leave blank to keep unchanged)" : "Password *"}</label>
                <input
                  type="password"
                  required={!editing}
                  minLength={editing && !form.password ? undefined : 6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Minimum 6 characters"
                />
              </div>
              <div className="admin-field full">
                <label className="row" style={{ gap: 8 }}>
                  <input
                    type="checkbox"
                    style={{ width: "auto" }}
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  />
                  Account Active
                </label>
              </div>
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Save Changes" : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
