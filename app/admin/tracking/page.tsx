"use client";
import { useEffect, useState, useCallback } from "react";

interface TrackingVehicle {
  vehicleId: string;
  regNo: string;
  type: string;
  gpsDeviceId: string;
  gpsOk: boolean;
  cctvWorking: boolean;
  driverName: string;
  driverPhone: string | null;
  routeName: string;
  stopsCount: number;
  studentCount: number;
  liveStatus: "Moving" | "Idle" | "Workshop" | "Offline";
  activeTripId: string | null;
  activeTripShift: string | null;
  lastTelemetry: {
    at: string;
    lat: number;
    lng: number;
    speed: number;
    ignition: boolean;
    gsm: number;
    battery: number;
    odo: number;
    source: string;
  } | null;
}

interface TrackingResponse {
  integrationStatus: string;
  integrationNote: string;
  vehicles: TrackingVehicle[];
}

export default function AdminTrackingPage() {
  const [data, setData] = useState<TrackingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/tracking", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load tracking overview");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load tracking overview");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Live Tracking</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Fleet GPS hardware status, active routes, assigned drivers, and latest saved telemetry.
          </p>
        </div>
        <button type="button" className="btn sm" onClick={() => void load()}>
          Refresh Snapshots
        </button>
      </div>

      <div
        className="panel"
        style={{ background: "#fef6e6", borderColor: "#f5d08a", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}
      >
        <div>
          <span className="chip warn" style={{ marginBottom: 6 }}>
            {data?.integrationStatus || "Tracking integration pending"}
          </span>
          <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "#4a3812" }}>
            {data?.integrationNote ||
              "Real-time GPS hardware stream is pending integration. Displaying latest database snapshots."}
          </p>
        </div>
      </div>

      {error && (
        <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="panel">Loading fleet tracking view...</div>
      ) : (
        <div className="panel">
          <div className="admin-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Vehicle</th>
                  <th>Driver</th>
                  <th>Route & Students</th>
                  <th>Status</th>
                  <th>Latest Snapshot (DB)</th>
                  <th>Hardware</th>
                </tr>
              </thead>
              <tbody>
                {(data?.vehicles || []).map((v) => (
                  <tr key={v.vehicleId}>
                    <td>
                      <span className="plate">{v.regNo}</span>
                      <div className="muted" style={{ fontSize: 12 }}>{v.type}</div>
                    </td>
                    <td>
                      <div>{v.driverName}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{v.driverPhone || "—"}</div>
                    </td>
                    <td>
                      <div>{v.routeName}</div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {v.stopsCount} stops · {v.studentCount} students
                      </div>
                    </td>
                    <td>
                      <span
                        className={`chip ${
                          v.liveStatus === "Moving"
                            ? "ok"
                            : v.liveStatus === "Workshop"
                            ? "bad"
                            : "warn"
                        }`}
                      >
                        {v.liveStatus}
                      </span>
                      {v.activeTripShift && (
                        <div className="muted" style={{ fontSize: 11.5, marginTop: 3 }}>
                          {v.activeTripShift} trip active
                        </div>
                      )}
                    </td>
                    <td>
                      {v.lastTelemetry ? (
                        <div style={{ fontSize: 12.5 }}>
                          <div>
                            {v.lastTelemetry.speed} km/h · {v.lastTelemetry.ignition ? "Ignition ON" : "Ignition OFF"}
                          </div>
                          <div className="muted">
                            {v.lastTelemetry.lat.toFixed(4)}, {v.lastTelemetry.lng.toFixed(4)}
                          </div>
                        </div>
                      ) : (
                        <span className="muted">No telemetry recorded</span>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: 12 }}>
                        IMEI: {v.gpsDeviceId}
                        <div className="muted">
                          GPS: {v.gpsOk ? "Configured" : "Check"} · CCTV: {v.cctvWorking ? "OK" : "Alert"}
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="panel" style={{ background: "#faf9f6" }}>
        <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Pending Real-Time Integration Modules</h3>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13.5, color: "#44423c", lineHeight: 1.7 }}>
          <li><b>Live GPS Socket / Polling Bridge:</b> Real-time coordinates from AIS-140 bus trackers over TCP/WebSockets.</li>
          <li><b>Live Map Push Notifications:</b> Real-time Parent ETA push alerts and stop arrival webhooks.</li>
          <li><b>Hardware RFID Auto-Sync:</b> Live smart-card reader tap ingestion directly into active trips.</li>
        </ul>
      </div>
    </div>
  );
}
