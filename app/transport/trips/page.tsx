"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

type TripStatus =
  | "Scheduled"
  | "Boarding"
  | "Started"
  | "In Progress"
  | "Delayed"
  | "Completed"
  | "Cancelled";

interface TripItem {
  id: string;
  date: string;
  routeId: string;
  routeName: string;
  routeCode: string;
  shift: "AM" | "PM" | "Special";
  vehicleId: string;
  vehicleRegNo: string;
  driverId: string | null;
  driverName: string;
  status: TripStatus;
  scheduledStartTime: string;
  expectedArrivalTime: string;
  actualArrivalTime: string | null;
  boardedCount: number;
  droppedCount: number;
  absentCount: number;
  totalStudents: number;
  notes?: string;
}

interface BusRef {
  id: string;
  regNo: string;
  status: string;
}

interface DriverRef {
  id: string;
  name: string;
  licenseExpired?: boolean;
}

interface RouteRef {
  id: string;
  name: string;
  vehicleId: string | null;
  driverId: string | null;
}

interface MonitorStudentLog {
  studentId: string;
  name: string;
  cls: string;
  stop: string;
  log: { status: string; boardAt?: string; dropAt?: string } | null;
}

export default function TransportTripsPage() {
  const [trips, setTrips] = useState<TripItem[]>([]);
  const [routes, setRoutes] = useState<RouteRef[]>([]);
  const [buses, setBuses] = useState<BusRef[]>([]);
  const [drivers, setDrivers] = useState<DriverRef[]>([]);
  const [today, setToday] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [monitorTrip, setMonitorTrip] = useState<{ trip: TripItem; studentLogs: MonitorStudentLog[] } | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    date: "",
    routeId: "",
    shift: "AM" as "AM" | "PM" | "Special",
    vehicleId: "",
    driverId: "",
    scheduledStartTime: "07:00",
    expectedArrivalTime: "07:55",
    status: "Scheduled" as TripStatus,
    notes: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("q", search.trim());
      if (statusFilter !== "all") qs.set("status", statusFilter);

      const res = await fetch(`/api/transport/trips?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load trips");
      setTrips(data.trips || []);
      setRoutes(data.routes || []);
      setBuses(data.buses || []);
      setDrivers(data.drivers || []);
      setToday(data.today || "");
      setForm((prev) => ({
        ...prev,
        date: prev.date || data.today || "",
        routeId: prev.routeId || data.routes?.[0]?.id || "",
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load trips");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    const firstRt = routes[0];
    setForm({
      date: today || new Date().toISOString().slice(0, 10),
      routeId: firstRt?.id || "",
      shift: "AM",
      vehicleId: firstRt?.vehicleId || "",
      driverId: firstRt?.driverId || "",
      scheduledStartTime: "07:00",
      expectedArrivalTime: "07:55",
      status: "Scheduled",
      notes: "",
    });
    setModalOpen(true);
    setError(null);
  }

  function handleRouteChange(routeId: string) {
    const rt = routes.find((r) => r.id === routeId);
    setForm((prev) => ({
      ...prev,
      routeId,
      vehicleId: rt?.vehicleId || prev.vehicleId,
      driverId: rt?.driverId || prev.driverId,
    }));
  }

  async function createTrip(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/transport/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to create trip");
      setNotice(data.message || "Trip created");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create trip");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(tripId: string, status: TripStatus) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/transport/trips/${encodeURIComponent(tripId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Unable to update trip status");
      return;
    }
    setNotice(data.message || "Trip updated");
    await load();
  }

  async function openMonitor(tripId: string) {
    const res = await fetch(`/api/transport/trips/${encodeURIComponent(tripId)}`, { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setMonitorTrip(data);
  }

  async function deleteTrip(t: TripItem) {
    if (!window.confirm(`Delete trip ${t.id}?`)) return;
    const res = await fetch(`/api/transport/trips/${encodeURIComponent(t.id)}`, { method: "DELETE" });
    if (res.ok) {
      setNotice("Trip deleted");
      await load();
    }
  }

  const columns: TableColumn<TripItem>[] = [
    {
      key: "id",
      label: "Trip ID & Timing",
      render: (t) => (
        <div>
          <b>{t.date} · {t.shift}</b>
          <div className="muted" style={{ fontSize: 11.5 }}>
            {t.scheduledStartTime} → ETA {t.expectedArrivalTime}
          </div>
          {t.actualArrivalTime && (
            <div className="muted" style={{ fontSize: 11 }}>
              Arrived: {new Date(t.actualArrivalTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "routeName",
      label: "Route",
      render: (t) => (
        <div>
          <b>{t.routeName}</b>
          <div className="muted" style={{ fontSize: 11.5 }}>{t.routeCode}</div>
        </div>
      ),
    },
    {
      key: "vehicleRegNo",
      label: "Bus & Driver",
      render: (t) => (
        <div>
          <span className="plate">{t.vehicleRegNo}</span>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{t.driverName}</div>
        </div>
      ),
    },
    {
      key: "boardedCount",
      label: "Riders",
      render: (t) => (
        <div style={{ fontSize: 12 }}>
          Boarded <b>{t.boardedCount}</b>/{t.totalStudents} · Dropped {t.droppedCount}
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (t) => {
        const cls =
          t.status === "Completed"
            ? "ok"
            : t.status === "Delayed" || t.status === "Cancelled"
            ? "bad"
            : ["Boarding", "Started", "In Progress"].includes(t.status)
            ? "warn"
            : "";
        return <span className={`chip ${cls}`}>{t.status}</span>;
      },
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (t) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 5, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => void openMonitor(t.id)}>Monitor</button>
          {t.status === "Scheduled" && (
            <button type="button" className="btn sm pri" onClick={() => void updateStatus(t.id, "Started")}>Start</button>
          )}
          {["Boarding", "Started", "In Progress", "Delayed"].includes(t.status) && (
            <>
              {t.status !== "Delayed" && (
                <button type="button" className="btn sm" onClick={() => void updateStatus(t.id, "Delayed")}>Delay</button>
              )}
              <button type="button" className="btn sm" onClick={() => void updateStatus(t.id, "Completed")}>Complete</button>
            </>
          )}
          {!["Completed", "Cancelled"].includes(t.status) && (
            <button type="button" className="btn sm danger" onClick={() => void updateStatus(t.id, "Cancelled")}>Cancel</button>
          )}
          <button type="button" className="btn sm" onClick={() => void deleteTrip(t)}>Delete</button>
        </div>
      ),
    },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Trip Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Create, start, monitor, delay, complete, or cancel transport trips across all routes.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openCreate}>+ Create Trip</button>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <DataTable
        columns={columns}
        rows={trips}
        rowKey={(t) => t.id}
        loading={loading}
        emptyText="No trips match the filter."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search trip, route, bus, driver..."
        toolbarRight={
          <select
            aria-label="Filter trips by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="Boarding">Boarding</option>
            <option value="Started">Started</option>
            <option value="In Progress">In Progress</option>
            <option value="Delayed">Delayed</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        }
      />

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 580 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Create Transport Trip</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={createTrip} className="admin-form-grid">
              <div className="admin-field">
                <label>Date *</label>
                <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Shift / Type *</label>
                <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value as "AM" | "PM" | "Special" })}>
                  <option value="AM">AM (Morning)</option>
                  <option value="PM">PM (Afternoon)</option>
                  <option value="Special">Special Trip</option>
                </select>
              </div>
              <div className="admin-field full">
                <label>Route *</label>
                <select required value={form.routeId} onChange={(e) => handleRouteChange(e.target.value)}>
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Assigned Bus *</label>
                <select required value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}>
                  <option value="">-- Select Bus --</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.regNo} ({b.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="admin-field">
                <label>Assigned Driver</label>
                <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}{d.licenseExpired ? " (License Expired!)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="admin-field">
                <label>Start Time</label>
                <input type="time" value={form.scheduledStartTime} onChange={(e) => setForm({ ...form, scheduledStartTime: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Expected Arrival Time</label>
                <input type="time" value={form.expectedArrivalTime} onChange={(e) => setForm({ ...form, expectedArrivalTime: e.target.value })} />
              </div>
              <div className="admin-field full">
                <label>Initial Status</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TripStatus })}>
                  <option value="Scheduled">Scheduled</option>
                  <option value="Boarding">Boarding</option>
                  <option value="Started">Started</option>
                  <option value="In Progress">In Progress</option>
                </select>
              </div>
              <div className="admin-field full">
                <label>Dispatch Notes</label>
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional instructions" />
              </div>
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Creating..." : "Create Trip"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {monitorTrip && (
        <div className="modal-bg" onClick={() => setMonitorTrip(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620, maxHeight: "86vh", overflowY: "auto" }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Trip Monitor · {monitorTrip.trip.routeName} ({monitorTrip.trip.shift})</h3>
              <button type="button" className="btn sm" onClick={() => setMonitorTrip(null)}>✕</button>
            </div>
            <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
              <span className="chip">{monitorTrip.trip.status}</span>
              <span className="plate">{monitorTrip.trip.vehicleRegNo}</span>
              <span className="muted">Driver: {monitorTrip.trip.driverName}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Stop</th>
                  <th>Boarding Status</th>
                </tr>
              </thead>
              <tbody>
                {monitorTrip.studentLogs.map((s) => (
                  <tr key={s.studentId}>
                    <td><b>{s.name}</b> ({s.cls})</td>
                    <td>{s.stop || "—"}</td>
                    <td>
                      <span className={`chip ${s.log ? "ok" : ""}`}>
                        {s.log?.status || "Waiting"}
                      </span>
                    </td>
                  </tr>
                ))}
                {monitorTrip.studentLogs.length === 0 && (
                  <tr><td colSpan={3} className="muted">No active students assigned to this route.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
