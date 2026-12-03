"use client";
import { useCallback, useEffect, useState } from "react";
import { daysUntil } from "@/lib/db/constants";
import type { RouteRecord, StudentRecord, VehicleRecord } from "@/lib/db/types";

export default function AllocationPage() {
  const [role, setRole] = useState("ops");
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [fillPct, setFillPct] = useState(100);

  const [editRouteId, setEditRouteId] = useState<string | null>(null);
  const [selectedVehId, setSelectedVehId] = useState("");
  const [overrideWarning, setOverrideWarning] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setRole(json.user?.role || "ops");
      setRoutes(json.routes || []);
      setVehicles(json.vehicles || []);
      setStudents(json.students || []);
      setFillPct(json.school?.routingReq?.seatFillPercent || 100);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  async function saveAllocation(override = false) {
    if (!editRouteId || !selectedVehId) return;
    const res = await fetch("/api/allocation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ routeId: editRouteId, vehicleId: selectedVehId, override }),
    });
    const json = await res.json();
    if (!res.ok) {
      if (res.status === 409 && role === "admin") {
        setOverrideWarning(json.error);
        return;
      }
      notify(json.error || "Allocation rejected");
      return;
    }
    setEditRouteId(null);
    setOverrideWarning(null);
    notify("Bus allocation saved");
    await load();
  }

  function isBusUsable(v: VehicleRecord) {
    return !v.inWorkshop && daysUntil(v.fcExpiry) >= 0 && daysUntil(v.permitExpiry) >= 0;
  }

  const routeStats = routes.map((r) => {
    const stuCount = students.filter((s) => s.active && s.routeId === r.id).length;
    const need = stuCount + (r.additionalPassengers || 0);
    const v = vehicles.find((x) => x.id === r.vehicleId);
    const allowed = v ? Math.floor(v.seatsPermitted * (fillPct / 100)) : 0;
    const occ = allowed > 0 ? Math.round((need / allowed) * 100) : 0;
    return { r, stuCount, need, v, allowed, occ };
  });

  const totalNeed = routeStats.reduce((s, x) => s + x.need, 0);
  const totalAvail = vehicles.filter(isBusUsable).reduce((s, v) => s + Math.floor(v.seatsPermitted * (fillPct / 100)), 0);
  const overCap = routeStats.filter((x) => x.v && x.need > x.allowed).length;
  const spareCount = vehicles.filter((v) => isBusUsable(v) && !routes.some((r) => r.vehicleId === v.id)).length;

  return (
    <>
      <h1>Bus allocation</h1>
      <p className="sub">Each route gets a bus big enough for its students + additionalPassengers, using {fillPct}% of permitted seats</p>

      <div className="stats">
        <div className="stat"><span>Seats needed</span><b>{totalNeed}</b></div>
        <div className="stat"><span>Seats available (usable)</span><b>{totalAvail}</b></div>
        <div className="stat"><span>Routes over capacity</span><b style={{ color: overCap ? "var(--red)" : undefined }}>{overCap}</b></div>
        <div className="stat"><span>Spare buses</span><b>{spareCount}</b></div>
      </div>

      <section className="panel">
        <div className="row between" style={{ marginBottom: 12 }}>
          <h2>Current allocation</h2>
          <span className="muted" style={{ fontSize: 12.5 }}>Seats needed vs allowed seats</span>
        </div>
        <table>
          <thead>
            <tr><th>Route</th><th>Bus</th><th>Students</th><th>Additional Passengers</th><th>Need</th><th>Allowed seats</th><th>Occupancy</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {routeStats.map(({ r, stuCount, need, v, allowed, occ }) => (
              <tr key={r.id}>
                <td><b>{r.name}</b></td>
                <td>{v ? <span className="plate">{v.regNo}</span> : <span className="chip bad">Unassigned</span>}</td>
                <td>{stuCount}</td>
                <td>{r.additionalPassengers}</td>
                <td><b>{need}</b></td>
                <td>{allowed}</td>
                <td>
                  <span className="occ"><i style={{ width: `${Math.min(100, occ)}%`, background: occ > 100 ? "var(--bad)" : "var(--blue)" }} /></span>
                  <span>{occ}%</span>
                </td>
                <td>
                  {!v ? (
                    <span className="chip bad">No bus</span>
                  ) : !isBusUsable(v) ? (
                    <span className="chip bad">{v.inWorkshop ? "Bus in workshop" : "Papers expired"}</span>
                  ) : need > allowed ? (
                    <span className="chip bad">Overloaded</span>
                  ) : occ < 40 ? (
                    <span className="chip live">Under-used</span>
                  ) : (
                    <span className="chip ok">OK</span>
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setEditRouteId(r.id);
                      setSelectedVehId(v?.id || "");
                      setOverrideWarning(null);
                    }}
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <div className="row between" style={{ marginBottom: 10 }}>
          <h2>Buses availability</h2>
          <span className="muted" style={{ fontSize: 12.5 }}>Usable = not in workshop &amp; Fitness/Permit valid</span>
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {vehicles.map((v) => {
            const assignedRoute = routes.find((r) => r.vehicleId === v.id);
            const ok = isBusUsable(v);
            return (
              <div key={v.id} className="row between" style={{ padding: "8px 10px", background: "var(--sunk)", borderRadius: 8 }}>
                <div className="row">
                  <span className="plate">{v.regNo}</span>
                  <span>{v.type} · <b>{v.seatsPermitted} seats</b> · {assignedRoute ? assignedRoute.name : "Spare"}</span>
                </div>
                {ok ? (
                  <span className="chip ok">Usable</span>
                ) : (
                  <span className="chip bad">{v.inWorkshop ? "In workshop" : "Papers expired"}</span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {editRouteId && (
        <div className="modal-bg" onClick={() => setEditRouteId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Allocate bus to route</h2>
            <div style={{ display: "grid", gap: 12 }}>
              <select value={selectedVehId} onChange={(e) => { setSelectedVehId(e.target.value); setOverrideWarning(null); }}>
                <option value="">Choose bus…</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.regNo} · {v.seatsPermitted} seats {isBusUsable(v) ? "" : `(${v.inWorkshop ? "Workshop" : "Expired papers"})`}
                  </option>
                ))}
              </select>

              {overrideWarning && (
                <div className="banner">
                  <div><b>Capacity Override Required:</b> {overrideWarning}</div>
                </div>
              )}

              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setEditRouteId(null)}>Cancel</button>
                {overrideWarning ? (
                  <button type="button" className="btn danger" onClick={() => saveAllocation(true)}>
                    Admin Override &amp; Save
                  </button>
                ) : (
                  <button type="button" className="btn pri" onClick={() => saveAllocation(false)}>Save allocation</button>
                )}
              </div>
            </div>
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
