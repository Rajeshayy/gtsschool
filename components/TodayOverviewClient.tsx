"use client";
import { PortalLogo } from "@/components/PortalLogo";
import { useState } from "react";
import Link from "next/link";
import type { AlertRecord, CalendarEventRecord, RouteRecord, TripRecord, VehicleRecord } from "@/lib/db/types";

export function TodayOverviewClient({
  schoolName,
  today,
  routes,
  vehicles,
  trips,
  alerts,
  calendar,
  studentCount,
  boardedCount,
  droppedCount,
  absentCount,
  safetyIssues,
}: {
  schoolName: string;
  today: string;
  routes: RouteRecord[];
  vehicles: VehicleRecord[];
  trips: TripRecord[];
  alerts: AlertRecord[];
  calendar: CalendarEventRecord[];
  studentCount: number;
  boardedCount: number;
  droppedCount: number;
  absentCount: number;
  safetyIssues: number;
}) {
  const [brief, setBrief] = useState<string | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);

  const [subRouteId, setSubRouteId] = useState<string | null>(null);
  const [subVehicleId, setSubVehicleId] = useState("");
  const [subReason, setSubReason] = useState("Bus breakdown / workshop");
  const [subScope, setSubScope] = useState<"today" | "perm">("today");

  const [toast, setToast] = useState<string | null>(null);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function generateBriefing() {
    setBriefLoading(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "Give me today's briefing: what needs my attention first?" }),
      });
      const json = await res.json();
      setBrief(json.reply || json.error || "Unable to generate briefing.");
    } finally {
      setBriefLoading(false);
    }
  }

  async function ackAlert(alertId: string) {
    const res = await fetch("/api/notices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ack_alert", alertId }),
    });
    if (res.ok) {
      window.location.reload();
    }
  }

  async function applySubstitute(e: React.FormEvent) {
    e.preventDefault();
    if (!subRouteId) return;
    const res = await fetch("/api/substitute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        routeId: subRouteId,
        substituteVehicleId: subVehicleId || undefined,
        reason: subReason,
        scope: subScope,
        notify: true,
      }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Failed to assign substitute");
    setSubRouteId(null);
    notify(json.message);
    window.location.reload();
  }

  const upcomingCal = calendar.filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <>
      <div className="p-banner">
        <PortalLogo style={{ width: "auto", height: 56 }} />
        <div>
          <b style={{ fontSize: 17, display: "block" }}>Transport Control Room</b>
          <span className="muted">{schoolName}, Attapur · {today}</span>
        </div>
        <div className="row" style={{ marginLeft: "auto" }}>
          <PortalLogo mark="operator" alt="GTS" style={{ width: "auto", height: 34 }} />
          <div style={{ fontSize: 12 }}>
            <b>Goutham Transport Solutions LLP</b>
            <div className="muted">Safe school transport since 2004</div>
          </div>
        </div>
      </div>

      {upcomingCal && (
        <div className="banner info">
          <div>
            <b>{upcomingCal.date === today ? "Today" : `Upcoming (${upcomingCal.date})`} · {upcomingCal.title}</b> —{" "}
            {upcomingCal.noTransport ? "No transport service" : `${upcomingCal.type}${upcomingCal.time ? ` at ${upcomingCal.time}` : ""}`}
            {upcomingCal.notify ? " · parents notified" : ""}
          </div>
          <Link className="btn sm" href="/calendar">Open calendar</Link>
        </div>
      )}

      {/* AI Daily Briefing */}
      <section className="panel" style={{ borderColor: "#c9d4ef" }}>
        <div className="row between">
          <div>
            <h2>AI daily briefing</h2>
            <p className="sub">What needs attention today, in priority order</p>
          </div>
          <button type="button" className="btn pri" onClick={generateBriefing} disabled={briefLoading}>
            {briefLoading ? "Generating…" : "Generate briefing"}
          </button>
        </div>
        {brief && (
          <div style={{ marginTop: 12, padding: 12, background: "var(--sunk)", borderRadius: 8, whiteSpace: "pre-wrap", fontSize: 13.5 }}>
            {brief}
          </div>
        )}
      </section>

      {/* KPIs */}
      <div className="stats">
        <div className="stat"><span>Students on transport</span><b>{studentCount}</b></div>
        <div className="stat"><span>Boardings logged</span><b>{boardedCount}</b></div>
        <div className="stat"><span>Drops completed</span><b>{droppedCount}</b></div>
        <div className="stat"><span>Marked absent</span><b>{absentCount}</b></div>
        <div className="stat">
          <span>Safety issues</span>
          <b style={{ color: safetyIssues > 0 ? "var(--red)" : undefined }}>{safetyIssues}</b>
        </div>
      </div>

      <div className="grid" style={{ alignItems: "start" }}>
        {/* Trips Per Route */}
        <section className="panel">
          <div className="row between" style={{ marginBottom: 12 }}>
            <h2>Trips</h2>
            <Link className="btn sm" href="/notices">Message parents</Link>
          </div>
          <table>
            <thead>
              <tr><th>Route</th><th>Morning</th><th>Afternoon</th><th></th></tr>
            </thead>
            <tbody>
              {routes.map((r) => {
                const v = vehicles.find((x) => x.id === r.vehicleId);
                const am = trips.find((t) => t.date === today && t.routeId === r.id && t.shift === "AM");
                const pm = trips.find((t) => t.date === today && t.routeId === r.id && t.shift === "PM");
                return (
                  <tr key={r.id}>
                    <td>
                      <b>{r.name}</b>
                      <div style={{ marginTop: 3 }}>{v && <span className="plate">{v.regNo}</span>}</div>
                    </td>
                    <td>
                      {!am ? (
                        <span className="chip">Not started</span>
                      ) : am.endedAt ? (
                        <span className="chip ok">Completed</span>
                      ) : (
                        <span className="chip live">Running</span>
                      )}
                    </td>
                    <td>
                      {!pm ? (
                        <span className="chip">Not started</span>
                      ) : pm.endedAt ? (
                        <span className="chip ok">Completed</span>
                      ) : (
                        <span className="chip live">Running</span>
                      )}
                    </td>
                    <td>
                      <button type="button" className="btn sm" onClick={() => setSubRouteId(r.id)}>
                        Substitute
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* Compliance & Bus Alerts */}
        <section className="panel">
          <div className="row between" style={{ marginBottom: 12 }}>
            <h2>Alerts needing action</h2>
            <span className="chip warn">{alerts.length} open</span>
          </div>
          {alerts.length === 0 ? (
            <p className="muted">No open alerts.</p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {alerts.slice(0, 8).map((a) => (
                <div
                  key={a.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 10px",
                    borderLeft: `3px solid ${a.severity === 0 ? "var(--bad)" : "var(--warn)"}`,
                    background: "var(--sunk)",
                    borderRadius: 6,
                  }}
                >
                  <div style={{ fontSize: 13 }}>
                    <span className={`chip ${a.severity === 0 ? "bad" : "warn"}`} style={{ marginRight: 6 }}>
                      {a.kind.replaceAll("_", " ")}
                    </span>
                    {a.message}
                  </div>
                  <div className="row" style={{ flexShrink: 0 }}>
                    {a.routeId && (
                      <button type="button" className="btn sm" onClick={() => setSubRouteId(a.routeId!)}>
                        Substitute bus
                      </button>
                    )}
                    <button type="button" className="btn sm" onClick={() => ackAlert(a.id)}>
                      Ack
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="row">
        <Link className="btn pri" href="/pickup-drop">Open pickup &amp; drop report</Link>
        <Link className="btn" href="/daily-report">Open daily arrival report</Link>
        <Link className="btn" href="/live">Live map</Link>
      </div>

      {/* Substitute Bus Modal */}
      {subRouteId && (
        <div className="modal-bg" onClick={() => setSubRouteId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Substitute bus / driver</h2>
            <form onSubmit={applySubstitute} style={{ display: "grid", gap: 12 }}>
              <select value={subVehicleId} onChange={(e) => setSubVehicleId(e.target.value)} required>
                <option value="">Select substitute bus…</option>
                {vehicles
                  .filter((v) => !v.inWorkshop)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.regNo} ({v.type} · {v.seatsPermitted} seats)
                    </option>
                  ))}
              </select>
              <select value={subReason} onChange={(e) => setSubReason(e.target.value)}>
                <option value="Bus breakdown / workshop">Bus breakdown / workshop</option>
                <option value="Pre-trip check failed">Pre-trip check failed</option>
                <option value="Driver absent">Driver absent</option>
                <option value="Papers expired">Papers expired</option>
              </select>
              <div className="seg">
                <button type="button" aria-pressed={subScope === "today"} onClick={() => setSubScope("today")}>
                  Today only (auto-reverts tomorrow)
                </button>
                <button type="button" aria-pressed={subScope === "perm"} onClick={() => setSubScope("perm")}>
                  Permanent change
                </button>
              </div>
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setSubRouteId(null)}>Cancel</button>
                <button type="submit" className="btn pri">Apply substitute &amp; notify parents</button>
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
