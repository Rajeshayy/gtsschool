"use client";
import { useCallback, useEffect, useState } from "react";
import type { RouteRecord, StudentRecord, VehicleRecord } from "@/lib/db/types";

export default function RoutesPage() {
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);

  const [editRoute, setEditRoute] = useState<RouteRecord | null>(null);
  const [rVeh, setRVeh] = useState("");
  const [rAdditionalPassengers, setRAdditionalPassengers] = useState("2");
  const [rStopsText, setRStopsText] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setRoutes(json.routes || []);
      setVehicles(json.vehicles || []);
      setStudents(json.students || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openEdit(r: RouteRecord) {
    setEditRoute(r);
    setRVeh(r.vehicleId || "");
    setRAdditionalPassengers(String(r.additionalPassengers || 0));
    setRStopsText(r.stops.map((s) => `${s.name} | ${s.time} | ${s.pmTime || "15:45"}`).join("\n"));
  }

  async function saveRoute(e: React.FormEvent) {
    e.preventDefault();
    const stops = rStopsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, time, pmTime] = line.split("|").map((x) => x.trim());
        return { name, time: time || "07:00", pmTime: pmTime || "15:45" };
      });

    const res = await fetch("/api/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editRoute?.id || undefined,
        vehicleId: rVeh || null,
        additionalPassengers: Number(rAdditionalPassengers),
        stops,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setEditRoute(null);
      setToast(json.message);
      setTimeout(() => setToast(null), 3000);
      await load();
    }
  }

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Routes &amp; stops</h1>
          <p className="sub">Manual route builder with ordered pickup/drop stops &amp; additional passenger seat counts</p>
        </div>
      </div>

      <div className="grid">
        {routes.map((r) => {
          const v = vehicles.find((x) => x.id === r.vehicleId);
          const kidCount = students.filter((s) => s.active && s.routeId === r.id).length;
          return (
            <section key={r.id} className="panel">
              <div className="row between" style={{ marginBottom: 10 }}>
                <div>
                  <h2>{r.name}</h2>
                  <div className="row" style={{ marginTop: 4 }}>
                    {v ? <span className="plate">{v.regNo}</span> : <span className="chip warn">No bus</span>}
                    <span className="chip">{kidCount} students + {r.additionalPassengers} additionalPassengers</span>
                  </div>
                </div>
                <button type="button" className="btn sm" onClick={() => openEdit(r)}>Edit route</button>
              </div>
              <ol className="timeline">
                {r.stops.map((s) => (
                  <li key={s.id} className="done">
                    <b>{s.name}</b>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      AM: {s.time} · PM: {s.pmTime || "15:45"} · ({s.lat.toFixed(4)}, {s.lng.toFixed(4)})
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>

      {editRoute && (
        <div className="modal-bg" onClick={() => setEditRoute(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Edit {editRoute.name}</h2>
            <form onSubmit={saveRoute} style={{ display: "grid", gap: 10 }}>
              <input aria-label="Route name" value={editRoute.name} readOnly />
              <select value={rVeh} onChange={(e) => setRVeh(e.target.value)}>
                <option value="">Unassigned bus</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo} ({v.seatsPermitted} seats)</option>)}
              </select>
              <label>
                <div className="muted" style={{ fontSize: 12 }}>Staff / Additional Passengers riding</div>
                <input type="number" value={rAdditionalPassengers} onChange={(e) => setRAdditionalPassengers(e.target.value)} style={{ width: "100%" }} />
              </label>
              <label>
                <div className="muted" style={{ fontSize: 12 }}>Stops (one per line: Stop Name | AM HH:MM | PM HH:MM)</div>
                <textarea rows={5} value={rStopsText} onChange={(e) => setRStopsText(e.target.value)} style={{ width: "100%", fontFamily: "monospace", fontSize: 12 }} />
              </label>
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setEditRoute(null)}>Cancel</button>
                <button type="submit" className="btn pri">Save route</button>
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
