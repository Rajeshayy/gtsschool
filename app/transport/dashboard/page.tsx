"use client";
import { VehicleDocumentAlerts } from "@/components/transport/VehicleDocumentAlerts";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { DashboardCard } from "@/components/admin/DashboardCard";

interface LiveBusItem {
  id: string;
  busNumber: string;
  regNo: string;
  status: string;
  driverName: string | null;
  routeName: string | null;
  currentTripStatus: string;
  liveBadge: "On Route" | "Delayed" | "Waiting" | "Offline" | "Emergency";
  hasLiveGps: boolean;
  trackingStatus: string;
  lastLocation: {
    lat: number;
    lng: number;
    speed: number;
    at: string;
  } | null;
}

interface DashboardResponse {
  today: string;
  departmentName: string;
  gpsStatus: string;
  stats: {
    totalBuses: number;
    activeBuses: number;
    totalDrivers: number;
    driversAvailable: number;
    activeRoutes: number;
    tripsRunningToday: number;
    studentsUsingTransport: number;
    activeAlerts: number;
    unreadNotifications: number;
  };
  liveOverview: LiveBusItem[];
}

function statusPill(badge: LiveBusItem["liveBadge"]) {
  switch (badge) {
    case "On Route":
      return { icon: "🟢", cls: "ok" };
    case "Delayed":
      return { icon: "🟡", cls: "warn" };
    case "Waiting":
      return { icon: "🔵", cls: "" };
    case "Emergency":
      return { icon: "🔴", cls: "bad" };
    default:
      return { icon: "⚪", cls: "" };
  }
}

export default function TransportDashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/transport/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load Transport Dashboard");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load Transport Dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return <div className="panel">Loading Transport Department Dashboard...</div>;
  }

  if (error && !data) {
    return (
      <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>
        <p>{error}</p>
        <button type="button" className="btn sm" onClick={() => void load()}>Retry</button>
      </div>
    );
  }

  const stats = data?.stats;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="portal-highlight row between">
        <div>
          <h1>Transport Department Operations</h1>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
            {data?.departmentName || "Transport Department"} · Date: {data?.today || "Today"}
          </p>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Link href="/transport/trips" className="btn sm pri">+ Create Trip</Link>
          <Link href="/transport/calendar" className="btn sm">Calendar</Link>
          <Link href="/transport/tracking" className="btn sm">📍 Live Map</Link>
          <button type="button" className="btn sm" onClick={() => void load()}>Refresh</button>
        </div>
      </div>

      <VehicleDocumentAlerts />
      <div
        className="panel"
        style={{
          background: data?.gpsStatus === "Live GPS Active" ? "#ecfdf3" : "#fef6e6",
          borderColor: data?.gpsStatus === "Live GPS Active" ? "#abefc6" : "#f5d08a",
          padding: "10px 14px",
        }}
      >
        <div className="between" style={{ gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 13.5 }}>
            <b>GPS Feed Status:</b> {data?.gpsStatus || "Waiting for GPS connection"}
            {data?.gpsStatus !== "Live GPS Active" && (
              <span className="muted" style={{ marginLeft: 8 }}>
                Bus locations appear when a tracker or driver app reports a GPS fix.
              </span>
            )}
          </div>
          <Link href="/transport/tracking" className="btn sm">Open fleet map</Link>
        </div>
      </div>

      <div className="admin-kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <DashboardCard icon="🚌" title="Total Buses" count={stats?.totalBuses ?? 0} subtitle="Registered fleet vehicles" href="/transport/buses" tone="blue" />
        <DashboardCard icon="🚍" title="Active Buses" count={stats?.activeBuses ?? 0} subtitle="Active / In Service" href="/transport/buses" tone="green" />
        <DashboardCard icon="👨‍✈️" title="Total Drivers" count={stats?.totalDrivers ?? 0} subtitle="Transport roster drivers" href="/transport/drivers" tone="blue" />
        <DashboardCard icon="🟢" title="Drivers Available" count={stats?.driversAvailable ?? 0} subtitle="Ready for assignment" href="/transport/drivers" tone="green" />
        <DashboardCard icon="🛣️" title="Active Routes" count={stats?.activeRoutes ?? 0} subtitle="Configured corridors" href="/transport/routes" tone="amber" />
        <DashboardCard icon="🚦" title="Trips Running Today" count={stats?.tripsRunningToday ?? 0} subtitle="Boarding / Started / Active" href="/transport/trips" tone={(stats?.tripsRunningToday ?? 0) > 0 ? "green" : "blue"} />
        <DashboardCard icon="👨‍🎓" title="Students Using Transport" count={stats?.studentsUsingTransport ?? 0} subtitle="Active route assignments" href="/transport/students" tone="blue" />
        <DashboardCard icon="⚠️" title="Active Alerts" count={stats?.activeAlerts ?? 0} subtitle="Unresolved incidents & warnings" href="/transport/alerts" tone={(stats?.activeAlerts ?? 0) > 0 ? "red" : "green"} />
      </div>

      <div className="panel">
        <div className="between" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>Live Transport Overview</h3>
            <p className="muted" style={{ margin: "2px 0 0", fontSize: 12.5 }}>
              Fleet operational statuses, active trips, driver pairings, and real GPS connection state.
            </p>
          </div>
          <Link href="/transport/tracking" className="btn sm">Live Tracking & Map →</Link>
        </div>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Bus / Reg No.</th>
                <th>Assigned Driver</th>
                <th>Assigned Route</th>
                <th>Current Trip Status</th>
                <th>Last Known Location</th>
                <th>Last Update</th>
                <th>Fleet Status</th>
              </tr>
            </thead>
            <tbody>
              {(data?.liveOverview || []).map((bus) => {
                const pill = statusPill(bus.liveBadge);
                return (
                  <tr key={bus.id}>
                    <td>
                      <span className="plate">{bus.regNo}</span>
                      <div className="muted" style={{ fontSize: 11.5 }}>{bus.busNumber} · {bus.status}</div>
                    </td>
                    <td>{bus.driverName || <span className="muted">Unassigned</span>}</td>
                    <td>{bus.routeName || <span className="muted">Unassigned</span>}</td>
                    <td><span className="chip">{bus.currentTripStatus}</span></td>
                    <td>
                      {bus.lastLocation ? (
                        <span style={{ fontSize: 12.5 }}>
                          {bus.lastLocation.lat.toFixed(4)}, {bus.lastLocation.lng.toFixed(4)} ({Math.round(bus.lastLocation.speed)} km/h)
                        </span>
                      ) : (
                        <span className="chip warn">Waiting for GPS connection</span>
                      )}
                    </td>
                    <td>
                      {bus.lastLocation ? (
                        <span className="muted" style={{ fontSize: 12 }}>
                          {new Date(bus.lastLocation.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <span className={`chip ${pill.cls}`}>
                        {pill.icon} {bus.liveBadge}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {(data?.liveOverview || []).length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">No buses configured yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
