"use client";
import { useEffect, useState, useCallback } from "react";

interface AlertNote {
  at: string;
  by: string;
  text: string;
}

interface AlertItem {
  id: string;
  kind: string;
  severity: number;
  message: string;
  vehicleRegNo: string | null;
  routeName: string | null;
  status: "Open" | "Acknowledged" | "Resolved";
  notes: AlertNote[];
  created_at: string;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
}

export default function TransportAlertsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [archNote, setArchNote] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [kindFilter, setKindFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [noteModalAlert, setNoteModalAlert] = useState<AlertItem | null>(null);
  const [noteText, setNoteText] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (kindFilter !== "all") qs.set("kind", kindFilter);
      const res = await fetch(`/api/transport/alerts?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load alerts");
      setAlerts(data.alerts || []);
      setArchNote(data.emergencyArchitectureNote || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load alerts");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, kindFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function updateAlert(id: string, payload: Record<string, unknown>) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/transport/alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to update alert");
      setNotice(data.message || "Incident updated");
      window.dispatchEvent(new Event("premia-transport-updated"));
      await load();
      return data.alert as AlertItem;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update alert");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function submitNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteModalAlert || !noteText.trim()) return;
    const updated = await updateAlert(noteModalAlert.id, { note: noteText.trim() });
    if (updated) {
      setNoteText("");
      setNoteModalAlert(null);
    }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Alerts &amp; Incidents</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Track fleet delays, driver compliance warnings, offline GPS alerts, maintenance alerts, and incident notes.
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <select
            aria-label="Filter alerts by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Acknowledged">Acknowledged</option>
            <option value="Resolved">Resolved</option>
          </select>
          <select
            aria-label="Filter alerts by type"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
          >
            <option value="all">All Categories</option>
            <option value="overspeed">Overspeed / Delayed</option>
            <option value="device_offline">GPS Offline</option>
            <option value="check_failed">Maintenance / Pre-Trip</option>
            <option value="expiry">Compliance / License</option>
            <option value="sos">Emergency SOS</option>
          </select>
        </div>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      <div className="panel">
        {loading ? (
          <p className="muted">Loading transport alerts...</p>
        ) : alerts.length === 0 ? (
          <p className="muted">No alerts match the selected filter.</p>
        ) : (
          <div className="stack" style={{ gap: 12 }}>
            {alerts.map((a) => (
              <div
                key={a.id}
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: a.status === "Resolved" ? "1px solid #e5e3dc" : "1px solid #f5c2c7",
                  background: a.status === "Resolved" ? "#faf9f6" : "#fff9f9",
                }}
              >
                <div className="between" style={{ gap: 10, flexWrap: "wrap" }}>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <span className={`chip ${a.kind === "sos" ? "bad" : a.status === "Resolved" ? "ok" : "warn"}`}>
                      {a.kind}
                    </span>
                    <span className={`chip ${a.status === "Resolved" ? "ok" : a.status === "Open" ? "bad" : "warn"}`}>
                      {a.status}
                    </span>
                    {a.vehicleRegNo && <span className="plate">{a.vehicleRegNo}</span>}
                    {a.routeName && <span className="muted" style={{ fontSize: 12 }}>{a.routeName}</span>}
                  </div>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {new Date(a.created_at).toLocaleString("en-IN")}
                  </span>
                </div>

                <p style={{ margin: "8px 0 6px", fontSize: 14, fontWeight: 500 }}>{a.message}</p>

                {a.notes && a.notes.length > 0 && (
                  <div style={{ margin: "6px 0", padding: "8px 10px", background: "#fff", borderRadius: 8, border: "1px solid #efede7" }}>
                    <div className="muted" style={{ fontSize: 11.5, marginBottom: 4 }}>Incident Notes:</div>
                    {a.notes.map((n, idx) => (
                      <div key={idx} style={{ fontSize: 12.5, marginBottom: 2 }}>
                        <b>{n.by}</b> ({new Date(n.at).toLocaleString("en-IN")}): {n.text}
                      </div>
                    ))}
                  </div>
                )}

                <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn sm" onClick={() => { setNoteModalAlert(a); setNoteText(""); }}>
                    Add Incident Note ({a.notes?.length || 0})
                  </button>
                  {a.status === "Open" && (
                    <button type="button" className="btn sm" disabled={saving} onClick={() => void updateAlert(a.id, { status: "Acknowledged" })}>
                      Acknowledge
                    </button>
                  )}
                  {a.status !== "Resolved" && (
                    <button type="button" className="btn sm pri" disabled={saving} onClick={() => void updateAlert(a.id, { status: "Resolved" })}>
                      Mark Resolved
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {archNote && (
        <div className="panel" style={{ background: "#faf9f6" }}>
          <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>Emergency Alert Integration Architecture</h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{archNote}</p>
        </div>
      )}

      {noteModalAlert && (
        <div className="modal-bg" onClick={() => setNoteModalAlert(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="between" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Add Incident Note</h3>
              <button type="button" className="btn sm" onClick={() => setNoteModalAlert(null)}>✕</button>
            </div>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{noteModalAlert.message}</p>
            <form onSubmit={submitNote} className="stack" style={{ gap: 10 }}>
              <textarea
                rows={4}
                required
                placeholder="Document driver call, action taken, or resolution note..."
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #d9d6ce" }}
              />
              <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn" onClick={() => setNoteModalAlert(null)}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>Save Note</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
