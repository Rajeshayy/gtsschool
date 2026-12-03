"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

interface ScheduleItem {
  id: string;
  routeId: string;
  routeName: string;
  vehicleId: string | null;
  vehicleRegNo: string;
  driverId: string | null;
  driverName: string;
  tripType: "AM" | "PM" | "Special";
  departureTime: string;
  expectedArrival: string;
  daysOfOperation: string[];
  active: boolean;
  notes?: string;
}

const ALL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function TransportSchedulePage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [routes, setRoutes] = useState<{ id: string; name: string; vehicleId: string | null; driverId: string | null }[]>([]);
  const [buses, setBuses] = useState<{ id: string; regNo: string; status: string }[]>([]);
  const [drivers, setDrivers] = useState<{ id: string; name: string; licenseExpired: boolean }[]>([]);
  const [tripTypeFilter, setTripTypeFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    routeId: "",
    vehicleId: "",
    driverId: "",
    tripType: "AM" as "AM" | "PM" | "Special",
    departureTime: "07:00",
    expectedArrival: "07:55",
    daysOfOperation: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as string[],
    active: true,
    notes: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = tripTypeFilter === "all" ? "" : `?tripType=${encodeURIComponent(tripTypeFilter)}`;
      const res = await fetch(`/api/transport/schedule${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load transport schedules");
      setSchedules(data.schedules || []);
      setRoutes(data.routes || []);
      setBuses(data.buses || []);
      setDrivers(data.drivers || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load transport schedules");
    } finally {
      setLoading(false);
    }
  }, [tripTypeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openAdd() {
    const firstRt = routes[0];
    setEditing(null);
    setForm({
      routeId: firstRt?.id || "",
      vehicleId: firstRt?.vehicleId || "",
      driverId: firstRt?.driverId || "",
      tripType: "AM",
      departureTime: "07:00",
      expectedArrival: "07:55",
      daysOfOperation: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      active: true,
      notes: "",
    });
    setModalOpen(true);
    setError(null);
  }

  function openEdit(s: ScheduleItem) {
    setEditing(s);
    setForm({
      routeId: s.routeId,
      vehicleId: s.vehicleId || "",
      driverId: s.driverId || "",
      tripType: s.tripType,
      departureTime: s.departureTime,
      expectedArrival: s.expectedArrival,
      daysOfOperation: s.daysOfOperation || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      active: s.active,
      notes: s.notes || "",
    });
    setModalOpen(true);
    setError(null);
  }

  function toggleDay(day: string) {
    setForm((prev) => ({
      ...prev,
      daysOfOperation: prev.daysOfOperation.includes(day)
        ? prev.daysOfOperation.filter((d) => d !== day)
        : [...prev.daysOfOperation, day],
    }));
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const url = editing ? `/api/transport/schedule/${editing.id}` : "/api/transport/schedule";
      const method = editing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save schedule");
      setNotice(data.message || "Schedule saved");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save schedule");
    } finally {
      setSaving(false);
    }
  }

  async function dispatchTodayTrip(s: ScheduleItem) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/transport/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        routeId: s.routeId,
        shift: s.tripType,
        vehicleId: s.vehicleId || undefined,
        driverId: s.driverId || undefined,
        scheduledStartTime: s.departureTime,
        expectedArrivalTime: s.expectedArrival,
        status: "Scheduled",
        notes: s.notes || `Dispatched from schedule ${s.id}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not dispatch trip");
      return;
    }
    setNotice(`Created today's ${s.tripType} trip for ${s.routeName}`);
  }

  async function removeSchedule(s: ScheduleItem) {
    if (!window.confirm(`Delete ${s.tripType} schedule for ${s.routeName}?`)) return;
    const res = await fetch(`/api/transport/schedule/${s.id}`, { method: "DELETE" });
    if (res.ok) {
      setNotice("Schedule deleted");
      await load();
    }
  }

  const columns: TableColumn<ScheduleItem>[] = [
    {
      key: "tripType",
      label: "Trip Type",
      render: (s) => (
        <span className={`chip ${s.tripType === "Special" ? "warn" : ""}`}>
          {s.tripType === "AM" ? "Morning (AM)" : s.tripType === "PM" ? "Afternoon (PM)" : "Special"}
        </span>
      ),
    },
    { key: "routeName", label: "Route", render: (s) => <b>{s.routeName}</b> },
    {
      key: "vehicleRegNo",
      label: "Bus & Driver",
      render: (s) => (
        <div>
          <div>{s.vehicleRegNo}</div>
          <div className="muted" style={{ fontSize: 12 }}>{s.driverName}</div>
        </div>
      ),
    },
    {
      key: "departureTime",
      label: "Departure → ETA",
      render: (s) => (
        <span>
          <b>{s.departureTime}</b> → {s.expectedArrival}
        </span>
      ),
    },
    {
      key: "daysOfOperation",
      label: "Operating Days",
      render: (s) => <span className="muted" style={{ fontSize: 12 }}>{(s.daysOfOperation || []).join(", ")}</span>,
    },
    {
      key: "active",
      label: "Status",
      render: (s) => <span className={`chip ${s.active ? "ok" : "bad"}`}>{s.active ? "Active" : "Paused"}</span>,
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (s) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => void dispatchTodayTrip(s)}>Dispatch Trip</button>
          <button type="button" className="btn sm" onClick={() => openEdit(s)}>Edit</button>
          <button type="button" className="btn sm danger" onClick={() => void removeSchedule(s)}>Delete</button>
        </div>
      ),
    },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Transport Schedule</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Manage recurring Morning, Afternoon, and Special trip timetables and operating days.
          </p>
        </div>
        <button type="button" className="btn pri" onClick={openAdd}>+ Add Schedule</button>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <div className="admin-tabs" style={{ marginBottom: 0 }}>
        {[
          { id: "all", label: "All Schedules" },
          { id: "AM", label: "Morning Trips (AM)" },
          { id: "PM", label: "Afternoon Trips (PM)" },
          { id: "Special", label: "Special Trips" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={`admin-tab-btn ${tripTypeFilter === t.id ? "active" : ""}`}
            onClick={() => setTripTypeFilter(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={schedules}
        rowKey={(s) => s.id}
        loading={loading}
        emptyText="No schedules configured in this view."
      />

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 580 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{editing ? "Edit Schedule" : "Add Transport Schedule"}</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={saveForm} className="admin-form-grid">
              <div className="admin-field">
                <label>Trip Type *</label>
                <select value={form.tripType} onChange={(e) => setForm({ ...form, tripType: e.target.value as "AM" | "PM" | "Special" })}>
                  <option value="AM">Morning Trip (AM)</option>
                  <option value="PM">Afternoon Trip (PM)</option>
                  <option value="Special">Special Trip</option>
                </select>
              </div>
              <div className="admin-field">
                <label>Route *</label>
                <select
                  required
                  value={form.routeId}
                  onChange={(e) => {
                    const rt = routes.find((r) => r.id === e.target.value);
                    setForm({
                      ...form,
                      routeId: e.target.value,
                      vehicleId: rt?.vehicleId || form.vehicleId,
                      driverId: rt?.driverId || form.driverId,
                    });
                  }}
                >
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Bus</label>
                <select value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}>
                  <option value="">-- Route Default --</option>
                  {buses.map((b) => <option key={b.id} value={b.id}>{b.regNo} ({b.status})</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Driver</label>
                <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
                  <option value="">-- Route Default --</option>
                  {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}{d.licenseExpired ? " (Expired)" : ""}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Departure Time *</label>
                <input type="time" required value={form.departureTime} onChange={(e) => setForm({ ...form, departureTime: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Expected Arrival *</label>
                <input type="time" required value={form.expectedArrival} onChange={(e) => setForm({ ...form, expectedArrival: e.target.value })} />
              </div>
              <div className="admin-field full">
                <label>Days of Operation</label>
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  {ALL_DAYS.map((day) => (
                    <label key={day} className="row" style={{ gap: 4, fontWeight: 400, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        style={{ width: "auto" }}
                        checked={form.daysOfOperation.includes(day)}
                        onChange={() => toggleDay(day)}
                      />
                      {day}
                    </label>
                  ))}
                </div>
              </div>
              <div className="admin-field full">
                <label className="row" style={{ gap: 8 }}>
                  <input type="checkbox" style={{ width: "auto" }} checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                  Schedule Active
                </label>
              </div>
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Update Schedule" : "Save Schedule"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
