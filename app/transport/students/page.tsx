"use client";
import { StudentFormModal, type StudentFormValues } from "@/components/admin/StudentFormModal";
import { routePickupNames } from "@/lib/transport/student-pickup";
import { findStudentRoute } from "@/lib/transport/student-import";
import { AttendancePersonButton } from "@/components/transport/AttendanceDetailsModal";
import { StudentPickupEditor } from "@/components/admin/StudentPickupEditor";
import type { StudentRouteOption } from "@/components/admin/StudentRouteEditor";
import { StudentBulkUpload } from "@/components/admin/StudentBulkUpload";
import { useEffect, useState } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";

interface StudentTransportItem {
  id: string;
  studentCode: string;
  name: string;
  cls: string;
  routeId: string | null;
  routeName: string | null;
  pickupStop: string;
  dropStop: string;
  active: boolean;
}

interface RouteOption {
  id: string;
  name: string;
  routeNo: number;
  routeCode?: string;
  stops: string[];
}

export default function TransportStudentsPage() {
  const [bulkOpen, setBulkOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newStudent, setNewStudent] = useState<StudentFormValues>({ studentCode: "", name: "", cls: "", section: "", parentName: "", parentPhone: "", routeId: "", pickupLocation: "", active: true });
  const [students, setStudents] = useState<StudentTransportItem[]>([]);
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [routeFilter, setRouteFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pickupRoute, setPickupRoute] = useState<StudentRouteOption | null>(null);
  const [pickupTarget, setPickupTarget] = useState<"pickupStop" | "dropStop">("pickupStop");
  const [editing, setEditing] = useState<StudentTransportItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    routeId: "",
    pickupStop: "",
    dropStop: "",
    active: true,
  });

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setSearch(q);
  }, []);

  const [rosterRevision, setRosterRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (search.trim()) qs.set("q", search.trim());
        if (routeFilter !== "all") qs.set("routeId", routeFilter);
        if (statusFilter !== "all") qs.set("status", statusFilter);

        const res = await fetch(`/api/transport/students?${qs.toString()}`, { cache: "no-store", signal: controller.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load student transport roster");
        if (controller.signal.aborted) return;
        setStudents(data.students || []);
        setRoutes(data.routes || []);
      } catch (e) {
        if (!controller.signal.aborted) {
          setStudents([]);
          setError(e instanceof Error ? e.message : "Failed to load student transport roster");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [search, routeFilter, statusFilter, rosterRevision]);

  async function createStudent(event: React.FormEvent) {
    event.preventDefault(); setCreating(true); setError(null); setNotice(null);
    try {
      const res = await fetch("/api/transport/students", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(newStudent) });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Unable to add student.");
      setAdding(false);
      setNewStudent({ studentCode: "", name: "", cls: "", section: "", parentName: "", parentPhone: "", routeId: "", pickupLocation: "", active: true });
      setNotice("Student added. Active students are also visible in the Transport Supervisor’s Student Directory.");
      window.dispatchEvent(new Event("premia-transport-updated"));
      setRosterRevision(revision => revision + 1);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to add student."); }
    finally { setCreating(false); }
  }

  async function addPickup(target: "pickupStop" | "dropStop") {
    setError(null);
    try {
      const res = await fetch("/api/student-routes", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load route.");
      const route = (data.routes as StudentRouteOption[]).find(route => route.id === form.routeId);
      if (!route) throw new Error("Select an active route first.");
      setPickupTarget(target);
      setPickupRoute(route);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to load route."); }
  }

  function openEdit(s: StudentTransportItem) {
    setEditing(s);
    setForm({
      routeId: s.routeId || "",
      pickupStop: s.pickupStop || "",
      dropStop: s.dropStop || s.pickupStop || "",
      active: s.active,
    });
    setError(null);
  }

  async function saveTransportAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/transport/students/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routeId: form.routeId || null,
          pickupStop: form.pickupStop,
          dropStop: form.dropStop,
          active: form.active,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update student transport");
      setNotice(data.message || "Student transport updated");
      setEditing(null);
      setRosterRevision(revision => revision + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update student transport");
    } finally {
      setSaving(false);
    }
  }

  async function toggleService(s: StudentTransportItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/transport/students/${s.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !s.active }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Update failed");
      return;
    }
    setNotice(data.message || "Transport service toggled");
    setRosterRevision(revision => revision + 1);
  }

  const searchedRoute = findStudentRoute(routes, search);
  const selectedRouteId = routeFilter === "all" && searchedRoute ? searchedRoute.id : routeFilter;
  const selectedRouteStops = routes.find((r) => r.id === form.routeId)?.stops || [];

  const columns: TableColumn<StudentTransportItem>[] = [
    {
      key: "studentCode",
      label: "Student ID",
      render: (s) => <span className="muted" style={{ fontSize: 12 }}>{s.studentCode}</span>,
    },
    {
      key: "name",
      label: "Student & Class",
      render: (s) => (
        <div>
          <AttendancePersonButton personType="student" personId={s.id} label={s.name} />
          <div className="muted" style={{ fontSize: 12 }}>Class {s.cls || "—"}</div>
        </div>
      ),
    },
    {
      key: "routeName",
      label: "Assigned Route",
      render: (s) => s.routeName || <span className="chip warn">Unassigned</span>,
    },
    {
      key: "pickupStop",
      label: "Pickup / Drop Stops",
      render: (s) => (
        <div style={{ fontSize: 12.5 }}>
          <div>Pickup: <b>{s.pickupStop || "—"}</b></div>
          <div className="muted">Drop: {s.dropStop || "—"}</div>
        </div>
      ),
    },
    {
      key: "active",
      label: "Transport Status",
      render: (s) => (
        <span className={`chip ${s.active ? "ok" : "bad"}`}>
          {s.active ? "Active" : "Inactive"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (s) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn sm" onClick={() => openEdit(s)}>Assign Route / Stop</button>
          <button type="button" className="btn sm" onClick={() => void toggleService(s)}>
            {s.active ? "Deactivate" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>Student Transport Management</h2>
        <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
          Add students and manage their routes, pickup/drop stops, and transport service status. Active students also appear in the Transport Supervisor’s Student Directory.
        </p>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <div><button type="button" className="btn pri" onClick={() => { setError(null); setAdding(true); }}>+ Add Student</button></div>
      <button type="button" className="btn" onClick={() => setBulkOpen(true)}>Bulk Student Upload</button>
      {bulkOpen && <StudentBulkUpload routes={routes} onClose={() => setBulkOpen(false)} onImported={count => {
        setBulkOpen(false);
        setNotice(`${count} students imported.`);
        setRosterRevision(value => value + 1);
      }} />}
      {adding && <><StudentFormModal form={newStudent} setForm={setNewStudent} routes={routes} editing={false} saving={creating} onClose={() => { if (!creating) setAdding(false); }} onSubmit={createStudent} />{error && <div role="alert" style={{ position: "fixed", bottom: 20, left: "10%", right: "10%", zIndex: 200, background: "#fef2f2", color: "#991b1b", padding: 16, borderRadius: 8 }}>{error}</div>}</>}
      <DataTable
        columns={columns}
        rows={students}
        rowKey={(s) => s.id}
        loading={loading}
        emptyText="No students match the filter."
        search={search}
        onSearchChange={(query) => { if (query !== search) setLoading(true); setSearch(query); }}
        searchPlaceholder="Search student ID, name, class, pickup stop or route..."
        toolbarRight={
          <>
            <select
              aria-label="Filter by route"
              value={selectedRouteId}
              onChange={(e) => {
                setLoading(true);
                if (searchedRoute) setSearch("");
                setRouteFilter(e.target.value);
              }}
              style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
            >
              <option value="all">All Routes</option>
              <option value="unassigned">Unassigned Only</option>
              {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select
              aria-label="Filter by transport status"
              value={statusFilter}
              onChange={(e) => { setLoading(true); setStatusFilter(e.target.value); }}
              style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
            >
              <option value="all">All Statuses</option>
              <option value="active">Transport Active</option>
              <option value="inactive">Transport Inactive</option>
            </select>
          </>
        }
      />

      {pickupRoute && <StudentPickupEditor route={pickupRoute} onCancel={() => setPickupRoute(null)} onCreated={(route, name) => {
        setRoutes(prev => prev.map(item => item.id === route.id ? { ...item, stops: routePickupNames(route) } : item));
        setForm(prev => ({ ...prev, [pickupTarget]: name, ...(pickupTarget === "pickupStop" && !prev.dropStop ? { dropStop: name } : {}) }));
        setPickupRoute(null);
      }} />}
      {editing && !pickupRoute && (
        <div className="modal-bg" onClick={() => setEditing(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Update Student Transport</h3>
              <button type="button" className="btn sm" onClick={() => setEditing(null)}>✕</button>
            </div>
            <form onSubmit={saveTransportAssignment} className="admin-form-grid">
              <div className="admin-field">
                <label>Student Name (Read-Only)</label>
                <input disabled value={editing.name} />
              </div>
              <div className="admin-field">
                <label>Student ID / Class (Read-Only)</label>
                <input disabled value={`${editing.studentCode} · Class ${editing.cls}`} />
              </div>
              <div className="admin-field full">
                <label>Assigned Route</label>
                <select value={form.routeId} onChange={(e) => setForm({ ...form, routeId: e.target.value, pickupStop: "", dropStop: "" })}>
                  <option value="">-- Unassigned --</option>
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              {([['pickupStop', 'Pickup Stop'], ['dropStop', 'Drop Stop']] as const).map(([key, label]) => <label className="admin-field" key={key}>
                {label}{form.routeId ? " *" : ""}
                <select value={form[key]} disabled={!form.routeId} required={Boolean(form.routeId)} onChange={e => { if (e.target.value === "__add_pickup__") void addPickup(key); else setForm({ ...form, [key]: e.target.value }); }}>
                  <option value="">{form.routeId ? "-- Select Route Stop --" : "-- Select Route First --"}</option>
                  <option value="__add_pickup__">+ Add Pickup</option>
                  {form[key] && !selectedRouteStops.includes(form[key]) && <option value={form[key]} disabled>Invalid stop — select a route stop</option>}
                  {selectedRouteStops.map((stop, index) => <option key={index} value={stop}>{stop}</option>)}
                </select>
              </label>)}
              {error && <p className="full" role="alert" style={{ color: "#b42318" }}>{error}</p>}
              <div className="admin-field full">
                <label className="row" style={{ gap: 8 }}>
                  <input type="checkbox" style={{ width: "auto" }} checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                  Transport Service Active
                </label>
              </div>
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : "Save Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
