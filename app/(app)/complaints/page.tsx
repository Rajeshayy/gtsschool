"use client";
import { useCallback, useEffect, useState } from "react";
import { COMPLAINT_CATEGORIES } from "@/lib/db/constants";
import type { ComplaintRecord, DriverRecord, VehicleRecord } from "@/lib/db/types";

export default function ComplaintsPage() {
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<"Open" | "In progress" | "Resolved" | "All">("Open");
  const [aboutFilter, setAboutFilter] = useState("All");

  // Modal: log complaint
  const [newOpen, setNewOpen] = useState(false);
  const [about, setAbout] = useState<"Bus" | "Driver" | "Attendant" | "Timing">("Bus");
  const [category, setCategory] = useState("Bus delayed");
  const [vehicleId, setVehicleId] = useState("");
  const [desc, setDesc] = useState("");

  // Modal: action / resolve
  const [selected, setSelected] = useState<ComplaintRecord | null>(null);
  const [nextStatus, setNextStatus] = useState<"Open" | "In progress" | "Resolved">("In progress");
  const [noteText, setNoteText] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setComplaints(json.complaints || []);
      setVehicles(json.vehicles || []);
      setDrivers(json.drivers || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createComplaint(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ about, category, description: desc, vehicleId: vehicleId || undefined }),
    });
    if (res.ok) {
      setNewOpen(false);
      setDesc("");
      await load();
    }
  }

  async function updateComplaint(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const res = await fetch("/api/complaints", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: selected.id, status: nextStatus, note: noteText }),
    });
    if (res.ok) {
      setSelected(null);
      setNoteText("");
      await load();
    }
  }

  const openCount = complaints.filter((c) => c.status !== "Resolved").length;
  const safetyOpen = complaints.filter((c) => c.status !== "Resolved" && c.severity === "High").length;
  const resolvedCount = complaints.filter((c) => c.status === "Resolved").length;

  const shown = complaints.filter(
    (c) =>
      (statusFilter === "All" || c.status === statusFilter) &&
      (aboutFilter === "All" || c.about === aboutFilter)
  );

  const byDriver = new Map<string, number>();
  complaints.forEach((c) => {
    if (c.driverId) byDriver.set(c.driverId, (byDriver.get(c.driverId) || 0) + 1);
  });

  const byBus = new Map<string, number>();
  complaints.forEach((c) => {
    if (c.vehicleId) byBus.set(c.vehicleId, (byBus.get(c.vehicleId) || 0) + 1);
  });

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Complaints</h1>
          <p className="sub">Bus, driver &amp; attendant complaints from parents and schools · safety complaints acted on within 24 hours</p>
        </div>
        <button type="button" className="btn pri" onClick={() => setNewOpen(true)}>Log a complaint</button>
      </div>

      <div className="stats">
        <div className="stat"><span>Open complaints</span><b>{openCount}</b></div>
        <div className="stat"><span>Safety complaints open</span><b style={{ color: safetyOpen ? "var(--red)" : undefined }}>{safetyOpen}</b></div>
        <div className="stat"><span>Resolved</span><b style={{ color: "var(--ok)" }}>{resolvedCount}</b></div>
        <div className="stat"><span>Total logged</span><b>{complaints.length}</b></div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.7fr) minmax(260px,1fr)", alignItems: "start" }}>
        <section className="panel">
          <div className="row between" style={{ marginBottom: 12 }}>
            <div className="seg">
              {(["Open", "In progress", "Resolved", "All"] as const).map((st) => (
                <button key={st} type="button" aria-pressed={statusFilter === st} onClick={() => setStatusFilter(st)}>
                  {st}
                </button>
              ))}
            </div>
            <div className="seg">
              {["All", "Bus", "Driver", "Attendant", "Timing"].map((ab) => (
                <button key={ab} type="button" aria-pressed={aboutFilter === ab} onClick={() => setAboutFilter(ab)}>
                  {ab}
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="muted">No complaints in this view.</p>
          ) : (
            <table>
              <thead>
                <tr><th>Raised</th><th>About</th><th>Complaint</th><th>By</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id}>
                    <td>{new Date(c.at).toLocaleDateString("en-IN")}</td>
                    <td><b>{c.about}</b></td>
                    <td>
                      {c.severity === "High" && <span className="chip bad" style={{ marginRight: 6 }}>Safety</span>}
                      <b>{c.category}</b>
                      <div className="muted" style={{ fontSize: 12.5 }}>{c.description}</div>
                      {c.notes.length > 0 && (
                        <div style={{ fontSize: 12, color: "var(--blue)", marginTop: 4 }}>
                          Latest note: {c.notes[c.notes.length - 1].text}
                        </div>
                      )}
                    </td>
                    <td>{c.role}<div className="muted" style={{ fontSize: 12 }}>{c.raisedByName}</div></td>
                    <td>
                      <span className={`chip ${c.status === "Resolved" ? "ok" : c.status === "In progress" ? "warn" : "bad"}`}>
                        {c.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          setSelected(c);
                          setNextStatus(c.status);
                        }}
                      >
                        Update
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="stack">
          <section className="panel">
            <h2 style={{ marginBottom: 10 }}>Drivers with most complaints</h2>
            {[...byDriver.entries()].map(([did, count]) => {
              const d = drivers.find((x) => x.id === did);
              return (
                <div key={did} className="row between" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                  <b>{d?.name || "Driver"}</b>
                  <span className="chip bad">{count}</span>
                </div>
              );
            })}
          </section>

          <section className="panel">
            <h2 style={{ marginBottom: 10 }}>Buses with most complaints</h2>
            {[...byBus.entries()].map(([vid, count]) => {
              const v = vehicles.find((x) => x.id === vid);
              return (
                <div key={vid} className="row between" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                  {v ? <span className="plate">{v.regNo}</span> : <span>Bus</span>}
                  <span className="chip warn">{count}</span>
                </div>
              );
            })}
          </section>
        </div>
      </div>

      {/* Log Complaint Modal */}
      {newOpen && (
        <div className="modal-bg" onClick={() => setNewOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Log a complaint</h2>
            <form onSubmit={createComplaint} style={{ display: "grid", gap: 12 }}>
              <div className="seg">
                {(["Bus", "Driver", "Attendant", "Timing"] as const).map((ab) => (
                  <button
                    key={ab}
                    type="button"
                    aria-pressed={about === ab}
                    onClick={() => {
                      setAbout(ab);
                      setCategory(COMPLAINT_CATEGORIES[ab][0]);
                    }}
                  >
                    {ab}
                  </button>
                ))}
              </div>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {COMPLAINT_CATEGORIES[about].map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                <option value="">Select bus (optional)…</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.regNo}</option>
                ))}
              </select>
              <textarea rows={3} placeholder="Details…" value={desc} onChange={(e) => setDesc(e.target.value)} required />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setNewOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Save complaint</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Complaint Modal */}
      {selected && (
        <div className="modal-bg" onClick={() => setSelected(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 8 }}>{selected.category}</h2>
            <p className="muted" style={{ marginBottom: 12 }}>{selected.description}</p>
            <form onSubmit={updateComplaint} style={{ display: "grid", gap: 12 }}>
              <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as "Open" | "In progress" | "Resolved")}>
                <option value="Open">Open</option>
                <option value="In progress">In progress</option>
                <option value="Resolved">Resolved</option>
              </select>
              <textarea rows={3} placeholder="Action taken / resolution note…" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setSelected(null)}>Cancel</button>
                <button type="submit" className="btn pri">Update complaint</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
