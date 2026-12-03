"use client";
import { findStudentRoute, studentMatchesText } from "@/lib/transport/student-import";
import { useCallback, useEffect, useState } from "react";
import type { RouteRecord, StudentRecord } from "@/lib/db/types";

export default function StudentsPage() {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [q, setQ] = useState("");
  const [routeFilter, setRouteFilter] = useState("all");

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [cls, setCls] = useState("");
  const [routeId, setRouteId] = useState("");
  const [stop, setStop] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [address, setAddress] = useState("");

  const [impOpen, setImpOpen] = useState(false);
  const [importIssues] = useState<{ index: number; code: string; name: string; status: string; errors: string[] }[]>([]);
  const [csv, setCsv] = useState("Student Name,Admission Number,Class,Section,Assigned Route,Bus Number,Pickup Point,Drop-off Point,Parent Name,Parent Phone,Uses Transport");
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setStudents(json.students || []);
      setRoutes(json.routes || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function addStudent(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", name, cls, routeId: routeId || null, stop, parentName, parentPhone, address }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Failed");
    setAddOpen(false);
    setName("");
    setCls("");
    setStop("");
    setParentName("");
    setParentPhone("");
    setAddress("");
    notify(json.message);
    await load();
  }

  async function importCsv(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "import_csv", csv }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Import failed");
    setImpOpen(false);
    notify(json.message);
    await load();
  }

  const query = q.trim().toLowerCase();
  const searchedRoute = findStudentRoute(routes, query);
  const filtered = students.filter((s) => {
    if (routeFilter !== "all" && s.routeId !== routeFilter) return false;
    if (searchedRoute) return s.routeId === searchedRoute.id;
    const route = routes.find(route => route.id === s.routeId);
    return studentMatchesText({ ...s, routeName: route?.name }, query);
  });

  const withLoc = students.filter((s) => s.lat != null && s.lng != null).length;

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Students &amp; home locations</h1>
          <p className="sub">{students.length} students · {withLoc} with saved GPS home coordinates · DPDP Act consent tracked</p>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => setImpOpen(true)}>Import CSV</button>
          <button type="button" className="btn pri" onClick={() => setAddOpen(true)}>+ Add student</button>
        </div>
      </div>

      <section className="panel">
        <div className="row" style={{ marginBottom: 12 }}>
          <input type="search" placeholder="Search name, stop, parent…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 240 }} />
          <select value={routeFilter} onChange={(e) => setRouteFilter(e.target.value)}>
            <option value="all">All Routes</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </div>

        <table>
          <thead>
            <tr><th>Student</th><th>Route &amp; Stop</th><th>Parent</th><th>RFID Card</th><th>Home Location</th><th>DPDP Consent</th></tr>
          </thead>
          <tbody>
            {filtered.map((s) => {
              const r = routes.find((x) => x.id === s.routeId);
              return (
                <tr key={s.id}>
                  <td><b>{s.name}</b> <span className="muted">{s.cls}</span></td>
                  <td>{r?.name || "Unassigned"}<div className="muted" style={{ fontSize: 12 }}>{s.stop || "—"}</div></td>
                  <td>{s.parentName}<div className="muted" style={{ fontSize: 12 }}>{s.parentPhone}</div></td>
                  <td><span style={{ fontFamily: "monospace", fontSize: 12 }}>{s.rfid}</span> <span className={`chip ${s.rfidStatus === "Active" ? "ok" : "bad"}`}>{s.rfidStatus}</span></td>
                  <td>{s.lat != null ? <span className="chip ok">📍 Saved ({s.locSource || "GPS"})</span> : <span className="chip warn">Missing</span>}</td>
                  <td>{s.consentRecorded ? <span className="chip ok">Recorded</span> : <span className="chip warn">Pending</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {addOpen && (
        <div className="modal-bg" onClick={() => setAddOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Add student</h2>
            <form onSubmit={addStudent} style={{ display: "grid", gap: 10 }}>
              <input placeholder="Student name" value={name} onChange={(e) => setName(e.target.value)} required />
              <input placeholder="Class & section (e.g. 4 A)" value={cls} onChange={(e) => setCls(e.target.value)} />
              <select value={routeId} onChange={(e) => setRouteId(e.target.value)}>
                <option value="">Select route…</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <input placeholder="Stop name" value={stop} onChange={(e) => setStop(e.target.value)} />
              <input placeholder="Parent name" value={parentName} onChange={(e) => setParentName(e.target.value)} required />
              <input placeholder="Parent 10-digit mobile" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} required />
              <input placeholder="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Save student</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {impOpen && (
        <div className="modal-bg" onClick={() => setImpOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 8 }}>Import students from CSV</h2>
            <p className="sub" style={{ marginBottom: 10 }}>Columns: Name, Class, Route, Stop, Parent Name, Parent Phone, Address</p>
            <form onSubmit={importCsv} style={{ display: "grid", gap: 10 }}>
              {importIssues.length > 0 && <button type="button" className="btn sm" onClick={async () => {
                const { utils, writeFile } = await import("xlsx");
                const book = utils.book_new();
                utils.book_append_sheet(book, utils.aoa_to_sheet([["Row", "Admission Number", "Student", "Result", "Reasons"],
                  ...importIssues.map(row => [row.index, row.code, row.name, row.status, row.errors.join(" ")])]), "Import errors");
                writeFile(book, "student-import-errors.xlsx");
              }}>Download error report</button>}
              <textarea rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} style={{ fontFamily: "monospace", fontSize: 12 }} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setImpOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Import students</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
