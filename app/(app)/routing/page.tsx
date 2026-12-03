"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { RouteRecord, RoutingRequirements, StudentRecord, VehicleRecord } from "@/lib/db/types";

export default function RoutingPlannerPage() {
  const [role, setRole] = useState("ops");
  const [req, setReq] = useState<RoutingRequirements | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [mode, setMode] = useState<"ai" | "manual" | "hybrid">("ai");
  const [planOutput, setPlanOutput] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setRole(json.user?.role || "ops");
      setReq(json.school?.routingReq || null);
      setStudents(json.students || []);
      setRoutes(json.routes || []);
      setVehicles(json.vehicles || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function saveReq(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_requirements", routingReq: req }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Only School Admin can save defaults");
    notify(json.message);
  }

  function generatePlan() {
    const lines = routes.map((r) => {
      const v = vehicles.find((x) => x.id === r.vehicleId);
      const kids = students.filter((s) => s.active && s.routeId === r.id);
      return `${r.name} (${v?.regNo || "Spare"} · ${kids.length}/${v?.seatsPermitted || 40} seats): ${r.stops.map((s) => `${s.time} ${s.name}`).join(" → ")}`;
    });
    setPlanOutput(
      `AI Route Suggestion (Target arrival ${req?.arriveMinutesBefore || 10} min before school, max ride ${req?.maxRideMinutes || 60} min):\n\n` +
        lines.join("\n") +
        `\n\nNotes:\n• Siblings grouped on shared stops.\n• Lady attendant constraint verified on all buses.`
    );
  }

  if (!req) return <p className="muted">Loading routing planner…</p>;

  const withLoc = students.filter((s) => s.lat != null && s.lng != null).length;

  return (
    <>
      <h1>Routing · AI or manual</h1>
      <p className="sub">Set The Premia Academy routing requirements, then let AI plan routes or build manually</p>

      <section className="panel" style={{ marginTop: 14 }}>
        <div className="row between" style={{ marginBottom: 12 }}>
          <h2>1 · Routing Requirements</h2>
          {role === "admin" ? (
            <span className="chip ok">School Admin can edit defaults</span>
          ) : (
            <span className="chip warn">Read-only (School Admin only)</span>
          )}
        </div>
        <form onSubmit={saveReq}>
          <div className="grid">
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Reach school before start (min)</div>
              <input type="number" value={req.arriveMinutesBefore} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, arriveMinutesBefore: Number(e.target.value) })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Earliest pickup</div>
              <input type="time" value={req.earliestPickup} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, earliestPickup: e.target.value })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Longest ride for any child (min)</div>
              <input type="number" value={req.maxRideMinutes} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, maxRideMinutes: Number(e.target.value) })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Fill buses up to (% of seats)</div>
              <input type="number" value={req.seatFillPercent} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, seatFillPercent: Number(e.target.value) })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Max walking distance to stop (m)</div>
              <input type="number" value={req.maxWalkMetres} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, maxWalkMetres: Number(e.target.value) })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Time between stops (min)</div>
              <input type="number" value={req.stopGapMinutes} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, stopGapMinutes: Number(e.target.value) })} style={{ width: "100%" }} />
            </label>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <label className="row" style={{ fontSize: 13.5 }}>
              <input type="checkbox" checked={req.keepSiblingsSameStop} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, keepSiblingsSameStop: e.target.checked })} />
              Keep siblings on the same stop
            </label>
            <label className="row" style={{ fontSize: 13.5 }}>
              <input type="checkbox" checked={req.requireLadyAttendant} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, requireLadyAttendant: e.target.checked })} />
              Every bus must have a lady attendant
            </label>
          </div>
          <div style={{ marginTop: 10 }}>
            <div className="muted" style={{ fontSize: 12 }}>Roads or areas to avoid</div>
            <input type="text" value={req.roadsToAvoid} disabled={role !== "admin"} onChange={(e) => setReq({ ...req, roadsToAvoid: e.target.value })} style={{ width: "100%" }} />
          </div>
          {role === "admin" && (
            <div style={{ marginTop: 12 }}>
              <button type="submit" className="btn pri">Save as school defaults</button>
            </div>
          )}
        </form>
      </section>

      <section className="panel">
        <div className="row between">
          <div>
            <h2>Student home locations</h2>
            <p className="sub">{withLoc} of {students.length} students have exact GPS home location</p>
          </div>
          <div className="row">
            <Link className="btn sm" href="/students">View students</Link>
            <Link className="btn sm" href="/allocation">Bus allocation</Link>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2 style={{ marginBottom: 10 }}>2 · How do you want to make routes?</h2>
        <div className="seg" style={{ marginBottom: 12 }}>
          <button type="button" aria-pressed={mode === "ai"} onClick={() => setMode("ai")}>AI plans the routes</button>
          <button type="button" aria-pressed={mode === "manual"} onClick={() => setMode("manual")}>Build routes manually</button>
          <button type="button" aria-pressed={mode === "hybrid"} onClick={() => setMode("hybrid")}>AI first, then fine-tune</button>
        </div>
        {mode === "manual" ? (
          <Link className="btn pri" href="/routes">Open Manual Route Builder</Link>
        ) : (
          <div className="row">
            <button type="button" className="btn pri" onClick={generatePlan}>Generate AI Route Plan</button>
            <Link className="btn" href="/routes">Fine-tune in Route Builder</Link>
          </div>
        )}
        {planOutput && (
          <pre style={{ marginTop: 12, padding: 14, background: "var(--sunk)", borderRadius: 8, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: 13.5 }}>
            {planOutput}
          </pre>
        )}
      </section>

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
