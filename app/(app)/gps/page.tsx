"use client";
import { useCallback, useEffect, useState } from "react";
import type { TelemetryRecord, VehicleRecord } from "@/lib/db/types";

export default function GpsDevicesPage() {
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryRecord[]>([]);
  const [offlineMinutes, setOfflineMinutes] = useState(2);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setVehicles(json.vehicles || []);
      setTelemetry(json.telemetry || []);
      setOfflineMinutes(json.school?.thresholds?.offlineMinutes || 2);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function simOverspeed(vehicleId: string) {
    const res = await fetch("/api/notices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sim_overspeed", vehicleId, speed: 54 }),
    });
    const json = await res.json();
    if (res.ok) {
      setToast(json.message);
      setTimeout(() => setToast(null), 3500);
      await load();
    }
  }

  return (
    <>
      <h1>AIS-140 GPS devices</h1>
      <p className="sub">Live hardware telemetry · devices silent for &gt;{offlineMinutes} min are flagged offline</p>

      <section className="panel" style={{ marginTop: 14 }}>
        <table>
          <thead>
            <tr><th>Bus</th><th>AIS-140 IMEI</th><th>Status</th><th>Speed</th><th>Ignition</th><th>Coordinates</th><th>Battery</th><th>Test</th></tr>
          </thead>
          <tbody>
            {vehicles.map((v) => {
              const tl = telemetry.find((t) => t.vehicleId === v.id);
              const ageMin = tl ? Math.round((Date.now() - new Date(tl.at).getTime()) / 60000) : 999;
              const online = tl && ageMin <= offlineMinutes;

              return (
                <tr key={v.id}>
                  <td><span className="plate">{v.regNo}</span></td>
                  <td style={{ fontFamily: "monospace" }}>{v.gpsDeviceId || "Not fitted"}</td>
                  <td>
                    {!v.gpsDeviceId ? (
                      <span className="chip">No device</span>
                    ) : online ? (
                      <span className="chip ok">Online · {ageMin === 0 ? "live" : `${ageMin}m ago`}</span>
                    ) : (
                      <span className="chip bad">Offline ({ageMin}m ago)</span>
                    )}
                  </td>
                  <td><b style={{ color: (tl?.speed || 0) > 40 ? "var(--red)" : undefined }}>{tl ? `${Math.round(tl.speed)} km/h` : "—"}</b></td>
                  <td>{tl ? (tl.ignition ? <span className="chip ok">ON</span> : <span className="chip">OFF</span>) : "—"}</td>
                  <td style={{ fontFamily: "monospace", fontSize: 12 }}>{tl ? `${tl.lat.toFixed(4)}, ${tl.lng.toFixed(4)}` : "—"}</td>
                  <td>{tl ? `${tl.battery} V` : "—"}</td>
                  <td>
                    <button type="button" className="btn sm" onClick={() => simOverspeed(v.id)}>
                      Simulate 54 km/h
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
