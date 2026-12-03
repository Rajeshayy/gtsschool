"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

interface TripItem {
  id: string;
  date: string;
  routeId: string;
  routeName: string;
  shift: "AM" | "PM";
  vehicleId: string;
  vehicleRegNo: string;
  driverId: string;
  driverName: string;
  status: "Scheduled" | "In Progress" | "Completed";
  scheduledTime: string;
  boardedCount: number;
  droppedCount: number;
  absentCount: number;
  totalStudents: number;
}

interface RouteRef {
  id: string;
  name: string;
  vehicleId: string | null;
  driverId: string | null;
}

export default function AdminTripsPage() {
  const [trips, setTrips] = useState<TripItem[]>([]);
  const [routes, setRoutes] = useState<RouteRef[]>([]);
  const [vehicles, setVehicles] = useState<{ id: string; regNo: string }[]>([]);
  const [drivers, setDrivers] = useState<{ id: string; name: string }[]>([]);
  const [today, setToday] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    date: "",
    routeId: "",
    shift: "AM" as "AM" | "PM",
    vehicleId: "",
    driverId: "",
    startNow: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "all") qs.set("status", statusFilter);
      const res = await fetch(`/api/admin/trips?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load trips");
      setTrips(data.trips || []);
      setRoutes(data.routes || []);
      setVehicles(data.vehicles || []);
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
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openScheduleModal() {
    const firstRt = routes[0];
    setForm({
      date: today || new Date().toISOString().slice(0, 10),
      routeId: firstRt?.id || "",
      shift: "AM",
      vehicleId: firstRt?.vehicleId || "",
      driverId: firstRt?.driverId || "",
      startNow: false,
    });
    setModalOpen(true);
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

  async function scheduleTrip(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to schedule trip");
      setNotice(data.message || "Trip scheduled");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to schedule trip");
    } finally {
      setSaving(false);
    }
  }

  async function updateTripStatus(t: TripItem, status: TripItem["status"]) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/trips", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, status }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(`Trip marked ${status}`);
      await load();
    } else {
      setError(data.error || "Update failed");
    }
  }

  async function deleteTrip(t: TripItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/admin/trips?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      setNotice("Trip deleted");
      await load();
    } else {
      setError(data.error || "Delete failed");
    }
  }

  const columns: TableColumn<TripItem>[] = [
    {
      key: "date",
      label: "Date & Shift",
      render: (t) => (
        <div>
          <b>{t.date}</b>
          <div className="muted" style={{ fontSize: 12 }}>
            {t.shift} Shift · {t.scheduledTime}
          </div>
        </div>
      ),
    },
    { key: "routeName", label: "Route", render: (t) => <b>{t.routeName}</b> },
    {
      key: "vehicleRegNo",
      label: "Vehicle & Driver",
      render: (t) => (
        <div>
          <div>{t.vehicleRegNo}</div>
          <div className="muted" style={{ fontSize: 12 }}>{t.driverName}</div>
        </div>
      ),
    },
    {
      key: "boardedCount",
      label: "Attendance",
      render: (t) => (
        <div style={{ fontSize: 12.5 }}>
          Boarded: <b>{t.boardedCount}</b> / {t.totalStudents}
          <div className="muted">Dropped: {t.droppedCount} · Absent: {t.absentCount}</div>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (t) => (
        <span
          className={`chip ${
            t.status === "Completed" ? "ok" : t.status === "In Progress" ? "warn" : ""
          }`}
        >
          {t.status}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (t) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          {t.status === "Scheduled" && (
            <button type="button" className="btn sm" onClick={() => void updateTripStatus(t, "In Progress")}>
              Start
            </button>
          )}
          {t.status !== "Completed" && (
            <button type="button" className="btn sm" onClick={() => void updateTripStatus(t, "Completed")}>
              Complete
            </button>
          )}
          <button type="button" className="btn sm danger" onClick={() => void deleteTrip(t)}>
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
          <h2 style={{ margin: 0, fontSize: 20 }}>Trips & Transport Schedule</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Schedule morning/afternoon school trips and track active trip completion across routes.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openScheduleModal}>
          + Schedule Trip
        </button>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <DataTable
        columns={columns}
        rows={trips}
        rowKey={(t) => t.id}
        loading={loading}
        emptyText="No trips match this filter."
        toolbarRight={
          <select
            aria-label="Filter trips by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
        }
      />

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Schedule Transport Trip</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={scheduleTrip} className="admin-form-grid">
              <div className="admin-field">
                <label>Date *</label>
                <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Shift *</label>
                <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value as "AM" | "PM" })}>
                  <option value="AM">AM (Morning Pickup)</option>
                  <option value="PM">PM (Afternoon Drop)</option>
                </select>
              </div>
              <div className="admin-field full">
                <label>Route *</label>
                <select required value={form.routeId} onChange={(e) => handleRouteChange(e.target.value)}>
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Vehicle</label>
                <select value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}>
                  <option value="">-- Route Default --</option>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Driver</label>
                <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
                  <option value="">-- Route Default --</option>
                  {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="admin-field full">
                <label className="row" style={{ gap: 8 }}>
                  <input type="checkbox" style={{ width: "auto" }} checked={form.startNow} onChange={(e) => setForm({ ...form, startNow: e.target.checked })} />
                  Mark trip as Started immediately
                </label>
              </div>
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Scheduling..." : "Save Trip"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
