"use client";
import { useCallback, useEffect, useState } from "react";
import type { RfidTapRecord, RouteRecord, StudentRecord, VehicleRecord } from "@/lib/db/types";

export default function RfidPage() {
  const [tab, setTab] = useState<"live" | "exceptions" | "cards" | "readers">("live");
  const [taps, setTaps] = useState<RfidTapRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [simVehicleId, setSimVehicleId] = useState("");
  const [simShift, setSimShift] = useState<"AM" | "PM">("PM");
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setTaps(json.taps || []);
    setStudents(json.students || []);
    setVehicles(json.vehicles || []);
    setRoutes(json.routes || []);
    if (json.vehicles?.[0]?.id) {
      const def = json.vehicles[1]?.id || json.vehicles[0].id;
      setSimVehicleId((prev) => prev || def);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function simTap(uid: string) {
    const res = await fetch("/api/rfid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, vehicleId: simVehicleId, shift: simShift }),
    });
    const json = await res.json();
    notify(json.message || json.error || "Tap processed");
    await load();
  }

  async function cardAction(action: "issue_missing" | "toggle_lost" | "replace", studentId = "") {
    const res = await fetch("/api/rfid", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, studentId }),
    });
    const json = await res.json();
    if (res.ok) {
      notify(json.message);
      await load();
    }
  }

  const exceptions = taps.filter((t) => t.flag !== null);
  const withCard = students.filter((s) => s.active && s.rfid).length;
  const activeReaders = vehicles.filter((v) => v.rfidReaderId).length;

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>RFID attendance</h1>
          <p className="sub">Students tap their GTS card when boarding and getting off · time and GPS location saved per tap</p>
        </div>
        <button type="button" className="btn pri" onClick={() => cardAction("issue_missing")}>
          Issue cards to students without one
        </button>
      </div>

      <div className="stats">
        <div className="stat"><span>Students with card</span><b>{withCard} / {students.length}</b></div>
        <div className="stat"><span>Taps today</span><b>{taps.length}</b></div>
        <div className="stat"><span>Exceptions</span><b style={{ color: exceptions.length ? "var(--red)" : undefined }}>{exceptions.length}</b></div>
        <div className="stat"><span>Buses with reader</span><b>{activeReaders} / {vehicles.length}</b></div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.6fr) minmax(280px,1fr)", alignItems: "start" }}>
        <section className="panel">
          <div className="seg" style={{ marginBottom: 14 }}>
            <button type="button" aria-pressed={tab === "live"} onClick={() => setTab("live")}>Live taps</button>
            <button type="button" aria-pressed={tab === "exceptions"} onClick={() => setTab("exceptions")}>Exceptions ({exceptions.length})</button>
            <button type="button" aria-pressed={tab === "cards"} onClick={() => setTab("cards")}>Cards</button>
            <button type="button" aria-pressed={tab === "readers"} onClick={() => setTab("readers")}>Bus readers</button>
          </div>

          {(tab === "live" || tab === "exceptions") && (
            <table>
              <thead>
                <tr><th>Time</th><th>Bus</th><th>Student</th><th>Tap</th><th>Location</th><th>Flag</th></tr>
              </thead>
              <tbody>
                {(tab === "exceptions" ? exceptions : taps).map((t) => {
                  const v = vehicles.find((x) => x.id === t.vehicleId);
                  return (
                    <tr key={t.id}>
                      <td>{new Date(t.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}</td>
                      <td>{v ? <span className="plate">{v.regNo}</span> : "—"}</td>
                      <td><b>{t.studentName}</b> <div className="muted" style={{ fontSize: 11.5, fontFamily: "monospace" }}>{t.uid}</div></td>
                      <td><span className={`chip ${t.dir === "in" ? "live" : t.dir === "out" ? "ok" : ""}`}>{t.dir.toUpperCase()}</span></td>
                      <td style={{ fontFamily: "monospace", fontSize: 12 }}>{t.lat != null && t.lng != null ? `${t.lat.toFixed(4)}, ${t.lng.toFixed(4)}` : "Unavailable"}</td>
                      <td>{t.flag ? <span className="chip bad">{t.flag}</span> : <span className="chip ok">OK</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === "cards" && (
            <table>
              <thead>
                <tr><th>Student</th><th>Route</th><th>Card UID</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const r = routes.find((x) => x.id === s.routeId);
                  return (
                    <tr key={s.id}>
                      <td><b>{s.name}</b> <span className="muted">{s.cls}</span></td>
                      <td>{r?.name || "Unassigned"}</td>
                      <td style={{ fontFamily: "monospace" }}>{s.rfid || "—"}</td>
                      <td><span className={`chip ${s.rfidStatus === "Active" ? "ok" : "bad"}`}>{s.rfidStatus}</span></td>
                      <td>
                        <div className="row">
                          <button type="button" className="btn sm" onClick={() => cardAction("toggle_lost", s.id)}>
                            {s.rfidStatus === "Lost" ? "Restore" : "Mark lost"}
                          </button>
                          <button type="button" className="btn sm" onClick={() => cardAction("replace", s.id)}>
                            Replace
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === "readers" && (
            <table>
              <thead>
                <tr><th>Bus</th><th>Reader ID</th><th>Status</th></tr>
              </thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.id}>
                    <td><span className="plate">{v.regNo}</span></td>
                    <td style={{ fontFamily: "monospace" }}>{v.rfidReaderId || "No reader"}</td>
                    <td>{v.rfidReaderId ? <span className="chip ok">Online</span> : <span className="chip warn">Phone NFC fallback</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Tap Simulator */}
        <section className="panel">
          <div className="row between" style={{ marginBottom: 10 }}>
            <h2>Tap simulator</h2>
            <span className="chip">Test rules</span>
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            <select value={simVehicleId} onChange={(e) => setSimVehicleId(e.target.value)}>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.regNo}</option>
              ))}
            </select>
            <div className="seg">
              <button type="button" aria-pressed={simShift === "AM"} onClick={() => setSimShift("AM")}>AM Shift</button>
              <button type="button" aria-pressed={simShift === "PM"} onClick={() => setSimShift("PM")}>PM Shift</button>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {students.slice(0, 6).map((s) => (
                <button key={s.id} type="button" className="btn sm" onClick={() => simTap(s.rfid)}>
                  {s.name}
                </button>
              ))}
              <button type="button" className="btn sm danger" onClick={() => simTap("E200DEADBEEF")}>
                Unknown card
              </button>
            </div>
            <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
              Tapping a student toggles board/drop. Tapping a student assigned to a different bus triggers a wrong-bus alert!
            </p>
          </div>
        </section>
      </div>

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
