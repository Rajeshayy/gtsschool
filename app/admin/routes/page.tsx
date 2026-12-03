"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

interface StopItem {
  id?: string;
  name: string;
  time: string;
  pmTime: string;
  lat: number;
  lng: number;
}

interface RouteItem {
  id: string;
  name: string;
  startLocation: string;
  endLocation: string;
  vehicleId: string | null;
  vehicleRegNo: string | null;
  driverId: string | null;
  driverName: string | null;
  studentCount: number;
  active: boolean;
  stops: StopItem[];
}

interface RefOption {
  id: string;
  label: string;
}

export default function AdminRoutesPage() {
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [drivers, setDrivers] = useState<RefOption[]>([]);
  const [vehicles, setVehicles] = useState<RefOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RouteItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    startLocation: "",
    endLocation: "The Premia Academy",
    driverId: "",
    vehicleId: "",
    stops: [{ name: "", time: "07:00", pmTime: "15:40", lat: 17.39, lng: 78.41 }] as StopItem[],
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rtRes, drvRes, vehRes] = await Promise.all([
        fetch("/api/routes", { cache: "no-store" }),
        fetch("/api/drivers", { cache: "no-store" }),
        fetch("/api/vehicles", { cache: "no-store" }),
      ]);
      const [rtJson, drvJson, vehJson] = await Promise.all([
        rtRes.json(),
        drvRes.json(),
        vehRes.json(),
      ]);
      if (!rtRes.ok) throw new Error(rtJson.error || "Failed to load routes");
      setRoutes(rtJson.routes || []);
      setDrivers((drvJson.drivers || []).map((d: { id: string; name: string }) => ({ id: d.id, label: d.name })));
      setVehicles((vehJson.vehicles || []).map((v: { id: string; regNo: string }) => ({ id: v.id, label: v.regNo })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load routes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openEdit(r: RouteItem) {
    setEditing(r);
    setForm({
      name: r.name,
      startLocation: r.startLocation || "",
      endLocation: r.endLocation || "The Premia Academy",
      driverId: r.driverId || "",
      vehicleId: r.vehicleId || "",
      stops:
        r.stops.length > 0
          ? r.stops.map((s) => ({ ...s, pmTime: s.pmTime || "15:45" }))
          : [{ name: "", time: "07:05", pmTime: "15:45", lat: 17.39, lng: 78.41 }],
    });
    setModalOpen(true);
  }

  function addStopRow() {
    setForm((prev) => ({
      ...prev,
      stops: [...prev.stops, { name: "", time: "07:15", pmTime: "15:55", lat: 17.39, lng: 78.41 }],
    }));
  }

  function updateStop(idx: number, patch: Partial<StopItem>) {
    setForm((prev) => ({
      ...prev,
      stops: prev.stops.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  }

  function removeStopRow(idx: number) {
    setForm((prev) => ({
      ...prev,
      stops: prev.stops.filter((_, i) => i !== idx),
    }));
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const cleanStops = form.stops
        .filter((s) => s.name.trim())
        .map((s) => ({ ...s, name: s.name.trim() }));

      const res = await fetch(`/api/routes/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startLocation: form.startLocation,
          endLocation: form.endLocation,
          driverId: form.driverId || null,
          vehicleId: form.vehicleId || null,
          stops: cleanStops,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update route");
      setNotice(data.message || "Route updated");

      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save route");
    } finally {
      setSaving(false);
    }
  }

  const filtered = routes.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${r.name} ${r.startLocation} ${r.endLocation} ${r.driverName || ""} ${r.vehicleRegNo || ""}`
      .toLowerCase()
      .includes(q);
  });

  const columns: TableColumn<RouteItem>[] = [
    {
      key: "name",
      label: "Route Name",
      render: (r) => (
        <div>
          <b>{r.name}</b>
          <div className="muted" style={{ fontSize: 12 }}>
            {r.startLocation || "—"} → {r.endLocation || "The Premia Academy"}
          </div>
        </div>
      ),
    },
    {
      key: "stops",
      label: "Stops",
      render: (r) => (
        <div>
          <b>{r.stops.length} stop(s)</b>
          <div className="muted" style={{ fontSize: 11.5 }}>
            {r.stops.slice(0, 3).map((s) => s.name).join(" · ") || "No stops"}
            {r.stops.length > 3 ? ` +${r.stops.length - 3} more` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "driverName",
      label: "Driver & Vehicle",
      render: (r) => (
        <div>
          <div>{r.driverName || "Unassigned"}</div>
          <div className="muted" style={{ fontSize: 12 }}>{r.vehicleRegNo || "No vehicle"}</div>
        </div>
      ),
    },
    {
      key: "studentCount",
      label: "Students",
      render: (r) => <b>{r.studentCount}</b>,
    },
    {
      key: "active",
      label: "Status",
      render: (r) => (
        <span className={`chip ${r.active ? "ok" : "bad"}`}>
          {r.active ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (r) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => openEdit(r)}>Edit</button>
        </div>
      ),
    },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Route Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Configure school bus corridors, stop timings, drivers, and assigned vehicles.
          </p>
        </div>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        loading={loading}
        emptyText="No routes found."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search route name, origin, driver, vehicle..."
      />

      {modalOpen && editing && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, maxHeight: "90vh", overflowY: "auto" }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Edit Route</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={saveForm} className="admin-form-grid">
              <div className="admin-field full">
                <label>Route Name *</label>
                <input value={form.name} readOnly />
              </div>
              <div className="admin-field">
                <label>Start Location</label>
                <input value={form.startLocation} onChange={(e) => setForm({ ...form, startLocation: e.target.value })} placeholder="Starting point" />
              </div>
              <div className="admin-field">
                <label>End Location</label>
                <input value={form.endLocation} onChange={(e) => setForm({ ...form, endLocation: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Assign Driver</label>
                <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Assign Vehicle</label>
                <select value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              </div>

              <div className="full" style={{ borderTop: "1px solid #efede7", paddingTop: 10 }}>
                <div className="between" style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 13.5 }}>Stops ({form.stops.length})</b>
                  <button type="button" className="btn sm" onClick={addStopRow}>+ Add Stop</button>
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  {form.stops.map((st, idx) => (
                    <div key={idx} className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <input
                        style={{ flex: "2 1 180px", padding: "7px 9px", borderRadius: 6, border: "1px solid #d9d6ce" }}
                        placeholder={`Stop ${idx + 1} name`}
                        value={st.name}
                        onChange={(e) => updateStop(idx, { name: e.target.value })}
                      />
                      <input
                        type="time"
                        style={{ padding: "7px 8px", borderRadius: 6, border: "1px solid #d9d6ce" }}
                        value={st.time}
                        title="Morning pickup"
                        onChange={(e) => updateStop(idx, { time: e.target.value })}
                      />
                      <input
                        type="time"
                        style={{ padding: "7px 8px", borderRadius: 6, border: "1px solid #d9d6ce" }}
                        value={st.pmTime}
                        title="Afternoon drop"
                        onChange={(e) => updateStop(idx, { pmTime: e.target.value })}
                      />
                      <button type="button" className="btn sm danger" onClick={() => removeStopRow(idx)}>✕</button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : "Update Route"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
