"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

type BusStatus = "Active" | "In Service" | "Maintenance" | "Inactive";

interface BusItem {
  id: string;
  busNumber: string;
  regNo: string;
  type: "Bus" | "Tempo Traveller" | "Van";
  seatsPermitted: number;
  driverId: string | null;
  driverName: string | null;
  routeId: string | null;
  routeName: string | null;
  gpsDeviceId: string;
  status: BusStatus;
  active: boolean;
  lastServiceDate: string;
  nextServiceDate: string;
}

interface RefDriver {
  id: string;
  name: string;
  licenseExpired?: boolean;
  licenceExpiry?: string;
}

interface RefRoute {
  id: string;
  name: string;
}

interface BusHistoryPayload {
  bus: BusItem;
  history: {
    trips: { id: string; date: string; shift: string; routeName: string; driverName: string; status: string }[];
    maintenance: { id: string; type: string; desc: string; status: string; openedOn: string }[];
    fuel: { id: string; date: string; litres: number; amount: number; odo: number }[];
  };
}

const STATUS_BADGE: Record<BusStatus, string> = {
  Active: "ok",
  "In Service": "ok",
  Maintenance: "warn",
  Inactive: "bad",
};

export default function TransportBusesPage() {
  const [buses, setBuses] = useState<BusItem[]>([]);
  const [drivers, setDrivers] = useState<RefDriver[]>([]);
  const [routes, setRoutes] = useState<RefRoute[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BusItem | null>(null);
  const [historyData, setHistoryData] = useState<BusHistoryPayload | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    busNumber: "",
    regNo: "",
    type: "Bus" as BusItem["type"],
    seatsPermitted: 40,
    driverId: "",
    routeId: "",
    gpsDeviceId: "",
    status: "Active" as BusStatus,
    lastServiceDate: "",
    nextServiceDate: "",
  });

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setSearch(q);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("q", search.trim());
      if (statusFilter !== "all") qs.set("status", statusFilter);

      const [busRes, drvRes, rtRes] = await Promise.all([
        fetch(`/api/transport/buses?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/transport/drivers", { cache: "no-store" }),
        fetch("/api/transport/routes", { cache: "no-store" }),
      ]);
      const [busJson, drvJson, rtJson] = await Promise.all([
        busRes.json(),
        drvRes.json(),
        rtRes.json(),
      ]);
      if (!busRes.ok) throw new Error(busJson.error || "Failed to load buses");
      setBuses(busJson.buses || []);
      setDrivers(drvJson.drivers || []);
      setRoutes(rtJson.routes || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load buses");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openAdd() {
    setEditing(null);
    const today = new Date().toISOString().slice(0, 10);
    setForm({
      busNumber: "",
      regNo: "",
      type: "Bus",
      seatsPermitted: 40,
      driverId: "",
      routeId: "",
      gpsDeviceId: "",
      status: "Active",
      lastServiceDate: today,
      nextServiceDate: "",
    });
    setModalOpen(true);
    setError(null);
  }

  function openEdit(b: BusItem) {
    setEditing(b);
    setForm({
      busNumber: b.busNumber || "",
      regNo: b.regNo,
      type: b.type,
      seatsPermitted: b.seatsPermitted,
      driverId: b.driverId || "",
      routeId: b.routeId || "",
      gpsDeviceId: b.gpsDeviceId || "",
      status: b.status,
      lastServiceDate: b.lastServiceDate || "",
      nextServiceDate: b.nextServiceDate || "",
    });
    setModalOpen(true);
    setError(null);
  }

  async function openHistory(b: BusItem) {
    setError(null);
    const res = await fetch(`/api/transport/buses/${b.id}`, { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setHistoryData(data);
    else setError(data.error || "Unable to load bus history");
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const url = editing ? `/api/transport/buses/${editing.id}` : "/api/transport/buses";
      const method = editing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          busNumber: form.busNumber,
          regNo: form.regNo,
          type: form.type,
          capacity: Number(form.seatsPermitted),
          driverId: form.driverId || null,
          routeId: form.routeId || null,
          gpsDeviceId: form.gpsDeviceId,
          status: form.status,
          lastServiceDate: form.lastServiceDate,
          nextServiceDate: form.nextServiceDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save bus");
      if (!editing) {
        await load();
        openEdit(data.bus);
        setNotice("Vehicle added. Select its route and save to complete assignment.");
        return;
      }
      setNotice(data.message || "Bus saved");
      setModalOpen(false);
      window.dispatchEvent(new Event("premia-transport-updated"));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bus");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(b: BusItem) {
    setError(null);
    setNotice(null);
    const nextStatus: BusStatus = b.active ? "Inactive" : "Active";
    const res = await fetch(`/api/transport/buses/${b.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Unable to update bus status");
      return;
    }
    setNotice(data.message || "Bus status updated");
    await load();
  }

  async function removeBus(b: BusItem) {
    if (!window.confirm(`Remove bus ${b.regNo} from the transport fleet?`)) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/transport/buses/${b.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Delete failed");
      return;
    }
    setNotice(data.message || "Bus removed");
    await load();
  }

  const columns: TableColumn<BusItem>[] = [
    {
      key: "regNo",
      label: "Bus & Reg Number",
      render: (b) => (
        <div>
          <span className="plate">{b.regNo}</span>
          <div className="muted" style={{ fontSize: 12 }}>
            {b.busNumber} · {b.type} ({b.seatsPermitted} seats)
          </div>
        </div>
      ),
    },
    {
      key: "driverName",
      label: "Assigned Driver",
      render: (b) => b.driverName || <span className="muted">Unassigned</span>,
    },
    {
      key: "routeName",
      label: "Assigned Route",
      render: (b) => b.routeName || <span className="muted">Unassigned</span>,
    },
    {
      key: "gpsDeviceId",
      label: "GPS & Service",
      render: (b) => (
        <div style={{ fontSize: 12 }}>
          <div>GPS: {b.gpsDeviceId || "—"}</div>
          <div className="muted">
            Last: {b.lastServiceDate || "—"} {b.nextServiceDate ? `· Next: ${b.nextServiceDate}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (b) => (
        <span className={`chip ${STATUS_BADGE[b.status] || ""}`}>{b.status}</span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (b) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => void openHistory(b)}>History</button>
          <button type="button" className="btn sm" onClick={() => openEdit(b)}>Edit</button>
          <button type="button" className="btn sm" onClick={() => void toggleActive(b)}>
            {b.active ? "Deactivate" : "Activate"}
          </button>
          <button type="button" className="btn sm danger" onClick={() => void removeBus(b)}>Delete</button>
        </div>
      ),
    },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Bus Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Manage buses, capacity, GPS devices, service dates, driver/route assignments, and fleet status.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openAdd}>+ Add Bus</button>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <DataTable
        columns={columns}
        rows={buses}
        rowKey={(b) => b.id}
        loading={loading}
        emptyText="No buses match this filter."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search bus number, registration, driver, route, GPS ID..."
        toolbarRight={
          <select
            aria-label="Filter buses by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="In Service">In Service</option>
            <option value="Maintenance">Maintenance</option>
            <option value="Inactive">Inactive</option>
          </select>
        }
      />

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 600 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{editing ? "Edit Bus" : "Add Bus"}</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={saveForm} className="admin-form-grid">
              <p className="full muted">{editing ? "Step 2: Assign a route to this vehicle and save." : "Step 1: Add the vehicle. You can assign its route next."}</p>
              {error && <p className="full" role="alert" style={{ color: "#b42318" }}>{error}</p>}
              <div className="admin-field">
                <label>Bus Number</label>
                <input value={form.busNumber} onChange={(e) => setForm({ ...form, busNumber: e.target.value })} placeholder="BUS-05" />
              </div>
              <div className="admin-field">
                <label>Registration Number *</label>
                <input required value={form.regNo} onChange={(e) => setForm({ ...form, regNo: e.target.value })} placeholder="TS 09 UA 9001" />
              </div>
              <div className="admin-field">
                <label>Vehicle Type</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as BusItem["type"] })}>
                  <option value="Bus">Bus</option>
                  <option value="Tempo Traveller">Tempo Traveller</option>
                  <option value="Van">Van</option>
                </select>
              </div>
              <div className="admin-field">
                <label>Capacity (Seats) *</label>
                <input type="number" min={1} required value={form.seatsPermitted} onChange={(e) => setForm({ ...form, seatsPermitted: Number(e.target.value) })} />
              </div>
              <div className="admin-field">
                <label>Assign Driver</label>
                <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}{d.licenseExpired ? " (License Expired!)" : ""}
                    </option>
                  ))}
                </select>
              </div>
{editing && (
              <div className="admin-field">
                <label>Assign Route</label>
                <select value={form.routeId} onChange={(e) => setForm({ ...form, routeId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              )}
              <div className="admin-field">
                <label>GPS Device ID</label>
                <input value={form.gpsDeviceId} onChange={(e) => setForm({ ...form, gpsDeviceId: e.target.value })} placeholder="IMEI / Tracker ID" />
              </div>
              <div className="admin-field">
                <label>Status *</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as BusStatus })}>
                  <option value="Active">Active</option>
                  <option value="In Service">In Service</option>
                  <option value="Maintenance">Maintenance (blocks active trips)</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <div className="admin-field">
                <label>Last Service Date</label>
                <input type="date" value={form.lastServiceDate} onChange={(e) => setForm({ ...form, lastServiceDate: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Next Service Date</label>
                <input type="date" value={form.nextServiceDate} onChange={(e) => setForm({ ...form, nextServiceDate: e.target.value })} />
              </div>
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Save Vehicle & Route" : "Add Bus & Continue"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyData && (
        <div className="modal-bg" onClick={() => setHistoryData(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, maxHeight: "88vh", overflowY: "auto" }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Bus History · {historyData.bus.regNo}</h3>
              <button type="button" className="btn sm" onClick={() => setHistoryData(null)}>✕</button>
            </div>
            <div className="stack" style={{ gap: 14, fontSize: 13.5 }}>
              <div>
                <b>Recent Trips ({historyData.history.trips.length})</b>
                {historyData.history.trips.length === 0 ? (
                  <p className="muted">No trips logged for this bus.</p>
                ) : (
                  <ul style={{ margin: "6px 0", paddingLeft: 18 }}>
                    {historyData.history.trips.map((t) => (
                      <li key={t.id}>{t.date} ({t.shift}) · {t.routeName} · {t.driverName} — <b>{t.status}</b></li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <b>Maintenance Logs ({historyData.history.maintenance.length})</b>
                {historyData.history.maintenance.length === 0 ? (
                  <p className="muted">No maintenance jobs recorded.</p>
                ) : (
                  <ul style={{ margin: "6px 0", paddingLeft: 18 }}>
                    {historyData.history.maintenance.map((m) => (
                      <li key={m.id}>{m.openedOn} · {m.type}: {m.desc} — <b>{m.status}</b></li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <b>Fuel History ({historyData.history.fuel.length})</b>
                {historyData.history.fuel.length === 0 ? (
                  <p className="muted">No fuel fills logged.</p>
                ) : (
                  <ul style={{ margin: "6px 0", paddingLeft: 18 }}>
                    {historyData.history.fuel.map((f) => (
                      <li key={f.id}>{f.date} · {f.litres} L · ₹{f.amount} (Odo {f.odo} km)</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
