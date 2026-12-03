"use client";
import { useCallback, useEffect, useState } from "react";
import type { NoticeRecord, RouteRecord, VehicleRecord } from "@/lib/db/types";

export default function NoticesPage() {
  const [notices, setNotices] = useState<NoticeRecord[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [audience, setAudience] = useState<"all" | "route" | "bus">("all");
  const [routeId, setRouteId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [channel, setChannel] = useState<"Push + WhatsApp" | "Push" | "WhatsApp">("Push + WhatsApp");
  const [text, setText] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setNotices(json.notices || []);
      setRoutes(json.routes || []);
      setVehicles(json.vehicles || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function sendNotice(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/notices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audience,
        routeId: audience === "route" ? routeId : undefined,
        vehicleId: audience === "bus" ? vehicleId : undefined,
        channel,
        text,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setText("");
      setToast(json.message);
      setTimeout(() => setToast(null), 3500);
      await load();
    }
  }

  return (
    <>
      <h1>Notices &amp; broadcast</h1>
      <p className="sub">Send transport notices to all parents, a route, or a specific bus via Push &amp; WhatsApp templates</p>

      <div className="grid" style={{ marginTop: 14, alignItems: "start" }}>
        <section className="panel">
          <h2 style={{ marginBottom: 12 }}>Send a notice</h2>
          <form onSubmit={sendNotice} style={{ display: "grid", gap: 10 }}>
            <div className="seg">
              <button type="button" aria-pressed={audience === "all"} onClick={() => setAudience("all")}>All parents</button>
              <button type="button" aria-pressed={audience === "route"} onClick={() => setAudience("route")}>One route</button>
              <button type="button" aria-pressed={audience === "bus"} onClick={() => setAudience("bus")}>One bus</button>
            </div>
            {audience === "route" && (
              <select value={routeId} onChange={(e) => setRouteId(e.target.value)} required>
                <option value="">Select route…</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            )}
            {audience === "bus" && (
              <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required>
                <option value="">Select bus…</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo}</option>)}
              </select>
            )}
            <select value={channel} onChange={(e) => setChannel(e.target.value as "Push + WhatsApp" | "Push" | "WhatsApp")}>
              <option value="Push + WhatsApp">Push + WhatsApp</option>
              <option value="Push">Push notification only</option>
              <option value="WhatsApp">WhatsApp template only</option>
            </select>
            <textarea rows={4} placeholder="Write notice message for parents…" value={text} onChange={(e) => setText(e.target.value)} required />
            <button type="submit" className="btn pri">Broadcast notice</button>
          </form>
        </section>

        <section className="panel">
          <h2 style={{ marginBottom: 12 }}>Sent notices</h2>
          {notices.length === 0 ? (
            <p className="muted">No notices sent yet.</p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {notices.map((n) => (
                <div key={n.id} style={{ padding: "10px 12px", background: "var(--sunk)", borderRadius: 8 }}>
                  <div className="row between" style={{ marginBottom: 4 }}>
                    <span className="chip live">{n.audience.toUpperCase()}</span>
                    <span className="muted" style={{ fontSize: 12 }}>{n.channel} · {n.date}</span>
                  </div>
                  <div style={{ fontSize: 13.5 }}>{n.text}</div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>By {n.by}</div>
                </div>
              ))}
            </div>
          )}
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
