"use client";
import { AttendancePersonButton } from "@/components/transport/AttendanceDetailsModal";
import { useEffect, useState, useCallback } from "react";
import { StudentFormModal } from "@/components/admin/StudentFormModal";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";
import { StudentBulkUpload } from "@/components/admin/StudentBulkUpload";
import { findStudentRoute, matchesStudentRoute, studentColumns, studentFieldOrder, studentMatchesText } from "@/lib/transport/student-import";

interface StudentItem {
  id: string;
  studentCode?: string;
  name: string;
  cls: string;
  section?: string;
  routeId: string | null;
  routeName?: string | null;
  routeCode?: string;
  stop: string;
  pickupLocation?: string;
  parentName: string;
  parentPhone: string;
  active: boolean;
}

interface RouteOption {
  id: string;
  name: string;
  routeNo: number;
  routeCode?: string;
  schoolId?: string;
  vehicleRegNo?: string;
  active?: boolean;
}

function studentValues(student: StudentItem): Record<(typeof studentFieldOrder)[number], string> {
  return {
    name: student.name, studentCode: student.studentCode || "", cls: student.cls, section: student.section || "",
    parentName: student.parentName, parentPhone: student.parentPhone, route: student.routeName || "Unassigned",
    stop: student.pickupLocation || student.stop || "", bus: "", drop: "", transport: student.routeId ? "Yes" : "No",
  };
}

export default function AdminStudentsPage() {
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [routeFilter, setRouteFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentItem | null>(null);
  const [viewing, setViewing] = useState<StudentItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [assistantQuery, setAssistantQuery] = useState("");
  const [assistantMessage, setAssistantMessage] = useState("");
  const [assistantError, setAssistantError] = useState("");
  const [asking, setAsking] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [form, setForm] = useState({
    studentCode: "",
    name: "",
    cls: "",
    section: "",
    parentName: "",
    parentPhone: "",
    routeId: "",
    pickupLocation: "",
    active: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [stuRes, rtRes] = await Promise.all([
        fetch("/api/students", { cache: "no-store" }),
        fetch("/api/routes", { cache: "no-store" }),
      ]);
      const [stuJson, rtJson] = await Promise.all([
        stuRes.json(),
        rtRes.json(),
      ]);
      if (!stuRes.ok) throw new Error(stuJson.error || "Failed to load students");
      if (!rtRes.ok) throw new Error(rtJson.error || "Failed to load routes");
      setStudents(stuJson.students || []);
      setRoutes((rtJson.routes || []).filter((route: RouteOption) => route.schoolId === stuJson.schoolId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load students");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openAdd() {
    setEditing(null);
    setForm({
      studentCode: "",
      name: "",
      cls: "",
      section: "",
      parentName: "",
      parentPhone: "",
      routeId: "",
      pickupLocation: "",
      active: true,
    });
    setModalOpen(true);
  }

  function openEdit(s: StudentItem) {
    setViewing(null);
    setEditing(s);
    setForm({
      studentCode: s.studentCode || "",
      name: s.name,
      cls: s.cls || "",
      section: s.section || "",
      parentName: s.parentName || "",
      parentPhone: s.parentPhone || "",
      routeId: s.routeId || "",
      pickupLocation: s.pickupLocation || s.stop || "",
      active: s.active,
    });
    setModalOpen(true);
  }

  async function saveForm(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const url = editing ? `/api/students/${editing.id}` : "/api/students";
      const method = editing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentCode: form.studentCode,
          name: form.name,
          cls: form.cls,
          section: form.section,
          parentName: form.parentName,
          parentPhone: form.parentPhone,
          routeId: form.routeId || null,
          pickupLocation: form.pickupLocation,
          stop: form.pickupLocation,
          active: form.active,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save student");
      setNotice(data.message || "Student saved");
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save student");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(s: StudentItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/students/${s.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !s.active }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.message || "Student status updated");
      await load();
    } else {
      setError(data.error || "Update failed");
    }
  }

  async function removeStudent(s: StudentItem) {
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/students/${s.id}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      setNotice(data.message || "Student removed");
      await load();
    } else {
      setError(data.error || "Delete failed");
    }
  }

  const query = search.trim().toLowerCase();
  const exactRoute = findStudentRoute(routes, query, route => route.vehicleRegNo || undefined);
  const selectedRouteId = routeFilter === "all" && exactRoute ? exactRoute.id : routeFilter;
  const studentQuery = exactRoute ? "" : query;
  const filtered = students.filter(s => (
    matchesStudentRoute(s.routeId, routeFilter) &&
    (!exactRoute || s.routeId === exactRoute.id) &&
    studentMatchesText(s, studentQuery)
  )).sort((a, b) => (a.routeName || "\uffff").localeCompare(b.routeName || "\uffff") || a.name.localeCompare(b.name));
  const selectedRoute = routes.find(route => route.id === selectedRouteId);

  function selectRoute(routeId: string) {
    setSearch("");
    setRouteFilter(routeId);
    setAssistantMessage("");
    setAssistantError("");
  }

  async function askRoute(event: React.FormEvent) {
    event.preventDefault();
    if (asking || !assistantQuery.trim()) return;
    setAsking(true);
    setAssistantMessage("");
    setAssistantError("");
    try {
      const response = await fetch("/api/students/bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "route_search", query: assistantQuery.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to find a route.");
      selectRoute(data.routeId);
      const name = routes.find(route => route.id === data.routeId)?.name;
      setAssistantMessage(name ? `Showing students assigned to ${name}.`
        : data.routeId === "unassigned" ? "Showing unassigned students." : "Showing all students.");
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : "Unable to find a route.");
    } finally {
      setAsking(false);
    }
  }

  async function exportStudents() {
    if (exporting) return;
    setExporting(true);
    setError(null);
    try {
      const params = new URLSearchParams({ routeId: selectedRouteId, q: studentQuery });
      const response = await fetch(`/api/students/bulk?${params}`, { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Unable to export students.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "students.xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export students.");
    } finally {
      setExporting(false);
    }
  }

  const columns: TableColumn<StudentItem>[] = [
    ...studentFieldOrder.map(key => ({
      key,
      label: studentColumns[key],
      render: (s: StudentItem) => key === "name"
        ? <AttendancePersonButton personType="student" personId={s.id} label={s.name} />
        : key === "route" && !s.routeName
          ? <span className="chip warn">Unassigned</span>
          : studentValues(s)[key] || "—",
    })),
    {
      key: "actions",
      label: "Actions",
      align: "right",
      render: (s) => (
        <div className="row" style={{ justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
          <span className={`chip ${s.active ? "ok" : "bad"}`}>{s.active ? "Active" : "Inactive"}</span>
          <button type="button" className="btn sm" onClick={() => setViewing(s)}>View</button>
          <button type="button" className="btn sm" onClick={() => openEdit(s)}>Edit</button>
          <button type="button" className="btn sm" onClick={() => void toggleStatus(s)}>
            {s.active ? "Deactivate" : "Activate"}
          </button>
          <button type="button" className="btn sm danger" onClick={() => void removeStudent(s)}>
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
          <h2 style={{ margin: 0, fontSize: 20 }}>Student Management</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Enroll students into school transport and assign bus routes & pickup stops.
          </p>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn" disabled={loading || exporting} onClick={() => void exportStudents()}>
            {exporting ? "Exporting…" : "Export Excel"}
          </button>
          <a className="btn" href="/api/students/sample" download>Download Sample Upload (CSV)</a>
          <button type="button" className="btn" disabled={loading} onClick={() => setBulkOpen(true)}>Bulk Student Upload</button>
          <button type="button" className="btn pri" onClick={openAdd}>+ Add Student</button>
        </div>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <div className="panel">
        <form className="admin-toolbar" onSubmit={askRoute} style={{ justifyContent: "flex-start", marginBottom: 0 }}>
          <label htmlFor="student-route-assistant"><strong>ChatGPT Route Assistant</strong></label>
          <input id="student-route-assistant" type="search" value={assistantQuery} maxLength={300}
            placeholder="Show students on Route 4" onChange={event => setAssistantQuery(event.target.value)}
            style={{ flex: "1 1 240px", maxWidth: 540 }} />
          <button type="submit" className="btn pri" disabled={asking || loading || !assistantQuery.trim()}>
            {asking ? "Finding route…" : "Find Route"}
          </button>
        </form>
        {assistantMessage && <p className="muted" role="status">{assistantMessage}</p>}
        {assistantError && <p role="alert" style={{ color: "#b42318" }}>{assistantError}</p>}
      </div>

      {!loading && <p className="muted" aria-live="polite" style={{ margin: 0 }}>
        {filtered.length} students · {selectedRoute ? selectedRoute.name : selectedRouteId === "unassigned" ? "Unassigned" : "All routes"}
      </p>}
      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(s) => s.id}
        loading={loading}
        emptyText="No students found."
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search Student Name, Student ID, class or route"
        toolbarRight={
          <select
            aria-label="Filter by route"
            value={selectedRouteId}
            onChange={(e) => {
              if (exactRoute) setSearch("");
              setRouteFilter(e.target.value);
              setAssistantMessage("");
              setAssistantError("");
            }}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Routes</option>
            <option value="unassigned">Unassigned Only</option>
            {routes.map((r) => <option key={r.id} value={r.id}>{r.name}{r.routeCode ? ` · ${r.routeCode}` : ""}</option>)}
          </select>
        }
      />

      {modalOpen && (
        <StudentFormModal form={form} setForm={setForm} routes={routes} editing={Boolean(editing)} saving={saving}
          showActive={false} onClose={() => setModalOpen(false)} onSubmit={saveForm} />
      )}
      {viewing && <div className="modal-bg" onClick={() => setViewing(null)}>
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="student-view-title"
          onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Escape") setViewing(null); }} style={{ maxWidth: 580 }}>
          <div className="between">
            <h3 id="student-view-title">View Student</h3>
            <button type="button" className="btn sm" autoFocus onClick={() => setViewing(null)}>Close</button>
          </div>
          <dl className="admin-form-grid">
            {studentFieldOrder.map(key => <div className="admin-field" key={key}>
              <dt className="muted">{studentColumns[key]}</dt>
              <dd style={{ marginInlineStart: 0 }}>{studentValues(viewing)[key] || "—"}</dd>
            </div>)}
          </dl>
          <button type="button" className="btn pri" onClick={() => openEdit(viewing)}>Edit</button>
        </div>
      </div>}
      {bulkOpen && <StudentBulkUpload routes={routes} onClose={() => setBulkOpen(false)} onImported={count => {
        setBulkOpen(false);
        selectRoute("all");
        setNotice(`Imported ${count} ${count === 1 ? "student" : "students"}.`);
        void load();
      }} />}
    </div>
  );
}
