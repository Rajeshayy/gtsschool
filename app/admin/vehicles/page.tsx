"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

interface VehicleItem {
  id: string;
  regNo: string;
  type: "Bus" | "Tempo Traveller" | "Van";
  seatsPermitted: number;
  driverId: string | null;
  driverName: string | null;
  routeId: string | null;
  routeName: string | null;
  attendant?: string;
  active: boolean;
  inWorkshop?: boolean;
}

interface RefOption {
  id: string;
  label: string;
}

export default function AdminVehiclesPage() {
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [drivers, setDrivers] = useState<RefOption[]>([]);
  const [routes, setRoutes] = useState<RefOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    regNo: "",
    type: "Bus" as VehicleItem["type"],
    seatsPermitted: 40,
    driverId: "",
    routeId: "",
    attendant: "",
    active: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [vehRes, drvRes, rtRes] = await Promise.all([
        fetch("/api/vehicles", { cache: "no-store" }),
        fetch("/api/drivers", { cache: "no-store" }),
        fetch("/api/routes", { cache: "no-store" }),
      ]);
      const [vehJson, drvJson, rtJson] = await Promise.all([
        vehRes.json(),
        drvRes.json(),
        rtRes.json(),
      ]);
      if (!vehRes.ok) throw new Error(vehJson.error || "Failed to load vehicles");
      setVehicles(vehJson.vehicles || []);
      setDrivers((drvJson.drivers || []).map((d: { id: string; name: string }) => ({ id: d.id, label: d.name })));
      setRoutes((rtJson.routes || []).map((r: { id: string; name: string }) => ({ id: r.id, label: r.name })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load vehicles");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openAdd() {
    setEditing(null);
    setForm({ regNo: "", type: "Bus", seatsPermitted: 40, driverId: "", routeId: "", attendant: "", active: true });
    setModalOpen(true);
  }

  function openEdit(v: VehicleItem) {
    setEditing(v);
    setForm({
      regNo: v.regNo,
      type: v.type,
      seatsPermitted: v.seatsPermitted,
      driverId: v.driverId || "",
      routeId: v.routeId || "",
      attendant: v.attendant || "",
      active: v.active,
    });
    setModalOpen(true);
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const url = editing ? `/api/vehicles/${editing.id}` : "/api/vehicles";
      const method = editing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regNo: form.regNo,
          type: form.type,
          seatsPermitted: Number(form.seatsPermitted),
          driverId: form.driverId || null,
          routeId: form.routeId || null,
          attendant: form.attendant,
          active: form.active,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save vehicle");
      if (!editing) {
        await load();
        openEdit(data.vehicle);
        setNotice("Vehicle added. Select its route and save to complete assignment.");
        return;
      }
      setNotice(data.message || "Vehicle saved");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save vehicle");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(v: VehicleItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/vehicles/${v.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !v.active }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.message || "Vehicle status updated");
      await load();
    } else {
      setError(data.error || "Update failed");
    }
  }

  async function removeVehicle(v: VehicleItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/vehicles/${v.id}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.message || "Vehicle removed");
      await load();
    } else {
      setError(data.error || "Delete failed");
    }
  }

  const filtered = vehicles.filter((v) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${v.regNo} ${v.type} ${v.driverName || ""} ${v.routeName || ""}`.toLowerCase().includes(q);
  });

  const columns: TableColumn<VehicleItem>[] = [
    {
      key: "regNo",
      label: "Vehicle Number",
      render: (v) => <span className="plate">{v.regNo}</span>,
    },
    { key: "type", label: "Vehicle Type" },
    {
      key: "seatsPermitted",
      label: "Capacity",
      render: (v) => `${v.seatsPermitted} seats`,
    },
    {
      key: "driverName",
      label: "Driver",
      render: (v) => v.driverName || "Unassigned",
    },
    {
      key: "routeName",
      label: "Assigned Route",
      render: (v) => v.routeName || "Unassigned",
    },
    {
      key: "active",
      label: "Status",
      render: (v) => (
        <span className={`chip ${v.active ? "ok" : "bad"}`}>
          {v.active ? "Active" : "Inactive / Workshop"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (v) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => openEdit(v)}>Edit</button>
          <button type="button" className="btn sm" onClick={() => void toggleStatus(v)}>
            {v.active ? "Deactivate" : "Activate"}
          </button>
          <button type="button" className="btn sm danger" onClick={() => void removeVehicle(v)}>
            Remove
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Vehicle Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Manage school buses, seating capacities, driver assignments, and route mappings.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openAdd}>
          + Add Vehicle
        </button>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(v) => v.id}
        loading={loading}
        emptyText="No vehicles found."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search vehicle number, type, driver, or route..."
      />

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{editing ? "Edit Vehicle" : "Add Vehicle"}</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={saveForm} className="admin-form-grid">
              <p className="full muted">{editing ? "Step 2: Assign a route to this vehicle and save." : "Step 1: Add the vehicle. You can assign its route next."}</p>
              {error && <p className="full" role="alert" style={{ color: "#b42318" }}>{error}</p>}
              <div className="admin-field">
                <label>Vehicle Number *</label>
                <input
                  required
                  value={form.regNo}
                  onChange={(e) => setForm({ ...form, regNo: e.target.value })}
                  placeholder="TS 09 UA 1234"
                />
              </div>
              <div className="admin-field">
                <label>Vehicle Type</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as VehicleItem["type"] })}>
                  <option value="Bus">Bus</option>
                  <option value="Tempo Traveller">Tempo Traveller</option>
                  <option value="Van">Van</option>
                </select>
              </div>
              <div className="admin-field">
                <label>Capacity (Seats) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.seatsPermitted}
                  onChange={(e) => setForm({ ...form, seatsPermitted: Number(e.target.value) })}
                />
              </div>
              <div className="admin-field">
                <label>Status</label>
                <select value={form.active ? "active" : "inactive"} onChange={(e) => setForm({ ...form, active: e.target.value === "active" })}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive / Workshop</option>
                </select>
              </div>
              <div className="admin-field">
                <label>Assign Driver</label>
                <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </div>
{editing && (
              <div className="admin-field">
                <label>Assign Route</label>
                <select value={form.routeId} onChange={(e) => setForm({ ...form, routeId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </div>
              )}
              <div className="admin-field full">
                <label>Lady Attendant Name</label>
                <input value={form.attendant} onChange={(e) => setForm({ ...form, attendant: e.target.value })} />
              </div>
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Save Vehicle & Route" : "Add Vehicle & Continue"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
