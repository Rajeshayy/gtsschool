"use client";
import { useEffect, useState, useCallback } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

interface StopItem {
  id?: string;
  name: string;
  time: string;
  pmTime: string;
  coordinatesVerified?: boolean;
  lat: number;
  lng: number;
}

interface RouteItem {
  id: string;
  routeCode: string;
  name: string;
  startLocation: string;
  endLocation: string;
  estimatedDistanceKm: number;
  estimatedDurationMin: number;
  vehicleId: string | null;
  vehicleRegNo: string | null;
  driverId: string | null;
  driverName: string | null;
  studentCount: number;
  active: boolean;
  stops: StopItem[];
}

export default function TransportRoutesPage() {
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [buses, setBuses] = useState<{ id: string; regNo: string; status: string }[]>([]);
  const [drivers, setDrivers] = useState<{ id: string; name: string; licenseExpired: boolean }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [geometryFile, setGeometryFile] = useState<File>();
  const [editing, setEditing] = useState<RouteItem | null>(null);
  const [detailsRoute, setDetailsRoute] = useState<{ route: RouteItem; students: { id: string; name: string; cls: string; stop: string }[] } | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    routeCode: "",
    startLocation: "",
    endLocation: "The Premia Academy",
    estimatedDistanceKm: 18,
    estimatedDurationMin: 45,
    vehicleId: "",
    driverId: "",
    stops: [{ name: "", time: "07:05", pmTime: "15:45", lat: 0, lng: 0 }] as StopItem[],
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

      const [rtRes, busRes, drvRes] = await Promise.all([
        fetch(`/api/transport/routes?${qs.toString()}`, { cache: "no-store" }),
        fetch("/api/transport/buses", { cache: "no-store" }),
        fetch("/api/transport/drivers", { cache: "no-store" }),
      ]);
      const [rtJson, busJson, drvJson] = await Promise.all([
        rtRes.json(),
        busRes.json(),
        drvRes.json(),
      ]);
      if (!rtRes.ok) throw new Error(rtJson.error || "Failed to load routes");
      setRoutes(rtJson.routes || []);
      setBuses(busJson.buses || []);
      setDrivers(drvJson.drivers || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load routes");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function openEdit(r: RouteItem) {
    setGeometryFile(undefined);
    setEditing(r);
    setForm({
      name: r.name,
      routeCode: r.routeCode || "",
      startLocation: r.startLocation || "",
      endLocation: r.endLocation || "The Premia Academy",
      estimatedDistanceKm: r.estimatedDistanceKm || 15,
      estimatedDurationMin: r.estimatedDurationMin || 40,
      vehicleId: r.vehicleId || "",
      driverId: r.driverId || "",
      stops:
        r.stops.length > 0
          ? r.stops.map((s) => ({ ...s, pmTime: s.pmTime || "15:45" }))
          : [{ name: "", time: "07:05", pmTime: "15:45", lat: 0, lng: 0 }],
    });
    setModalOpen(true);
    setError(null);
  }

  async function viewDetails(r: RouteItem) {
    const res = await fetch(`/api/transport/routes/${r.id}`, { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setDetailsRoute(data);
  }

  function addStop() {
    setForm((prev) => ({
      ...prev,
      stops: [...prev.stops, { name: "", time: "07:15", pmTime: "15:55", lat: 0, lng: 0 }],
    }));
  }

  function moveStop(idx: number, dir: -1 | 1) {
    setForm((prev) => {
      const next = [...prev.stops];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, stops: next };
    });
  }

  function updateStop(idx: number, patch: Partial<StopItem>) {
    setForm((prev) => ({
      ...prev,
      stops: prev.stops.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  }

  function removeStop(idx: number) {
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

      let geometry: { lat: number; lng: number }[] | undefined;
      if (geometryFile) {
        if (geometryFile.size > 1024 * 1024) throw new Error("Choose a GeoJSON file under 1 MB.");
        const parsed = JSON.parse(await geometryFile.text());
        const line = parsed.type === "Feature" ? parsed.geometry : parsed;
        if (line?.type !== "LineString" || !Array.isArray(line.coordinates)) throw new Error("Choose a GeoJSON LineString for the verified bus path.");
        geometry = line.coordinates.map((coordinate: number[]) => ({ lng: coordinate[0], lat: coordinate[1] }));
      }
      const res = await fetch(`/api/transport/routes/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeCode: form.routeCode,
          startLocation: form.startLocation || cleanStops[0]?.name || "",
          endLocation: form.endLocation,
          estimatedDistanceKm: Number(form.estimatedDistanceKm),
          estimatedDurationMin: Number(form.estimatedDurationMin),
          vehicleId: form.vehicleId || null,
          driverId: form.driverId || null,
          geometry,
          stops: cleanStops,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save route");
      setNotice(data.message || "Route saved");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save route");
    } finally {
      setSaving(false);
    }
  }

  const columns: TableColumn<RouteItem>[] = [
    {
      key: "name",
      label: "Route & Code",
      render: (r) => (
        <div>
          <span className="chip" style={{ fontSize: 11, marginRight: 6 }}>{r.routeCode}</span>
          <b>{r.name}</b>
          <div className="muted" style={{ fontSize: 12 }}>
            {r.startLocation || "—"} → {r.endLocation} ({r.estimatedDistanceKm} km · {r.estimatedDurationMin} min)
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
            {r.stops.slice(0, 3).map((s) => s.name).join(" → ") || "No stops"}
          </div>
        </div>
      ),
    },
    {
      key: "vehicleRegNo",
      label: "Assigned Bus & Driver",
      render: (r) => (
        <div>
          <div>{r.vehicleRegNo || <span className="muted">No bus</span>}</div>
          <div className="muted" style={{ fontSize: 12 }}>{r.driverName || "No driver"}</div>
        </div>
      ),
    },
    { key: "studentCount", label: "Students", render: (r) => <b>{r.studentCount}</b> },
    {
      key: "active",
      label: "Status",
      render: (r) => <span className={`chip ${r.active ? "ok" : "bad"}`}>{r.active ? "Active" : "Inactive"}</span>,
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (r) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => void viewDetails(r)}>Details</button>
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
            Create corridors, reorder boarding stops, estimate distance & duration, and pair buses/drivers.
          </p>
        </div>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <DataTable
        columns={columns}
        rows={routes}
        rowKey={(r) => r.id}
        loading={loading}
        emptyText="No routes match this filter."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search route name, code, start/end point, bus..."
        toolbarRight={
          <select
            aria-label="Filter routes by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Routes</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        }
      />

      {modalOpen && editing && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 680, maxHeight: "90vh", overflowY: "auto" }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Edit Route</h3>
              <button type="button" className="btn sm" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={saveForm} className="admin-form-grid">
              <div className="admin-field">
                <label>Route Name *</label>
                <input value={form.name} readOnly />
              </div>
              <div className="admin-field">
                <label>Route Code</label>
                <input value={form.routeCode} onChange={(e) => setForm({ ...form, routeCode: e.target.value })} placeholder="RT-04" />
              </div>
              <div className="admin-field">
                <label>Start Point</label>
                <input value={form.startLocation} onChange={(e) => setForm({ ...form, startLocation: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>End Point</label>
                <input value={form.endLocation} onChange={(e) => setForm({ ...form, endLocation: e.target.value })} />
              </div>
              <div className="admin-field">
                <label>Estimated Distance (km)</label>
                <input type="number" min={1} value={form.estimatedDistanceKm} onChange={(e) => setForm({ ...form, estimatedDistanceKm: Number(e.target.value) })} />
              </div>
              <div className="admin-field">
                <label>Estimated Duration (minutes)</label>
                <input type="number" min={5} value={form.estimatedDurationMin} onChange={(e) => setForm({ ...form, estimatedDurationMin: Number(e.target.value) })} />
              </div>
              <div className="admin-field">
                <label>Assign Bus</label>
                <select value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {buses.map((b) => <option key={b.id} value={b.id}>{b.regNo} ({b.status})</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label>Assign Driver</label>
                <select value={form.driverId} onChange={(e) => setForm({ ...form, driverId: e.target.value })}>
                  <option value="">-- Unassigned --</option>
                  {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}{d.licenseExpired ? " (Expired)" : ""}</option>)}
                </select>
              </div>

              <label className="admin-field full">Verified route path (optional GeoJSON LineString)
                <input type="file" accept=".geojson,.json" onChange={event => setGeometryFile(event.target.files?.[0])} />
              </label>
              <div className="full" style={{ borderTop: "1px solid #efede7", paddingTop: 10 }}>
                <div className="between" style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 13.5 }}>Ordered Stops ({form.stops.length})</b>
                  <button type="button" className="btn sm" onClick={addStop}>+ Add Stop</button>
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  {form.stops.map((st, idx) => (
                    <div key={idx} className="row" style={{ gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <span className="muted" style={{ fontSize: 12, width: 20 }}>{idx + 1}.</span>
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
                        title="AM Pickup"
                        onChange={(e) => updateStop(idx, { time: e.target.value })}
                      />
                      <input
                        type="time"
                        style={{ padding: "7px 8px", borderRadius: 6, border: "1px solid #d9d6ce" }}
                        value={st.pmTime}
                        title="PM Drop"
                        onChange={(e) => updateStop(idx, { pmTime: e.target.value })}
                      />
                      <input type="number" step="any" min={-90} max={90} aria-label={`Stop ${idx + 1} latitude`} placeholder="Latitude"
                        value={st.lat || ""} onChange={event => updateStop(idx, { lat: Number(event.target.value) })} />
                      <input type="number" step="any" min={-180} max={180} aria-label={`Stop ${idx + 1} longitude`} placeholder="Longitude"
                        value={st.lng || ""} onChange={event => updateStop(idx, { lng: Number(event.target.value) })} />
                      <label><input type="checkbox" checked={st.coordinatesVerified === true}
                        onChange={event => updateStop(idx, { coordinatesVerified: event.target.checked })} /> Coordinates verified</label>
                      <button type="button" className="btn sm" disabled={idx === 0} onClick={() => moveStop(idx, -1)} title="Move up">↑</button>
                      <button type="button" className="btn sm" disabled={idx === form.stops.length - 1} onClick={() => moveStop(idx, 1)} title="Move down">↓</button>
                      <button type="button" className="btn sm danger" onClick={() => removeStop(idx)}>✕</button>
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

      {detailsRoute && (
        <div className="modal-bg" onClick={() => setDetailsRoute(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, maxHeight: "88vh", overflowY: "auto" }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{detailsRoute.route.routeCode} · {detailsRoute.route.name}</h3>
              <button type="button" className="btn sm" onClick={() => setDetailsRoute(null)}>✕</button>
            </div>
            <div className="stack" style={{ gap: 10, fontSize: 13.5 }}>
              <div><b>Corridor:</b> {detailsRoute.route.startLocation} → {detailsRoute.route.endLocation}</div>
              <div><b>Distance / Duration:</b> {detailsRoute.route.estimatedDistanceKm} km · ~{detailsRoute.route.estimatedDurationMin} min</div>
              <div><b>Bus / Driver:</b> {detailsRoute.route.vehicleRegNo || "Unassigned"} · {detailsRoute.route.driverName || "Unassigned"}</div>
              <div>
                <b>Stops Sequence:</b>
                <ol style={{ margin: "6px 0", paddingLeft: 20 }}>
                  {detailsRoute.route.stops.map((s, i) => (
                    <li key={i}>{s.name} — AM {s.time} / PM {s.pmTime || "15:45"}</li>
                  ))}
                </ol>
              </div>
              <div>
                <b>Assigned Students ({detailsRoute.students.length}):</b>
                <ul style={{ margin: "6px 0", paddingLeft: 20 }}>
                  {detailsRoute.students.map((st) => (
                    <li key={st.id}>{st.name} ({st.cls}) — Stop: {st.stop}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
