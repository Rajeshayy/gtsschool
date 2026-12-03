"use client";
import { useEffect, useState, useCallback } from "react";
import { DashboardCard } from "@/components/admin/DashboardCard";

interface ReportsPayload {
  generatedAt: string;
  summary: {
    totalBuses: number;
    activeBuses: number;
    inactiveOrMaintBuses: number;
    totalTrips: number;
    delayedTrips: number;
    studentsUsingTransport: number;
  };
  filters: {
    routes: { id: string; name: string }[];
    buses: { id: string; regNo: string }[];
    drivers: { id: string; name: string }[];
  };
  routeUtilization: {
    routeId: string;
    routeCode: string;
    routeName: string;
    vehicleRegNo: string;
    driverName: string;
    studentsCount: number;
    capacity: number;
    utilizationPct: number;
    tripsCount: number;
    active: boolean;
  }[];
  busUtilization: {
    vehicleId: string;
    busNumber: string;
    regNo: string;
    type: string;
    capacity: number;
    studentsAssigned: number;
    utilizationPct: number;
    status: string;
    tripsCount: number;
    odo: number;
  }[];
  driverActivity: {
    driverId: string;
    employeeId: string;
    name: string;
    phone: string;
    licenceExpiry: string;
    licenseExpired: boolean;
    availabilityStatus: string;
    assignedVehicleRegNo: string;
    assignedRouteName: string;
    tripsInPeriod: number;
  }[];
  tripHistory: {
    id: string;
    date: string;
    shift: string;
    routeName: string;
    vehicleRegNo: string;
    driverName: string;
    status: string;
    boardedCount: number;
    droppedCount: number;
  }[];
  delayedTrips: {
    id: string;
    date: string;
    shift: string;
    routeName: string;
    vehicleRegNo: string;
    driverName: string;
    scheduledStartTime: string;
    expectedArrivalTime: string;
  }[];
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function TransportReportsPage() {
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [tab, setTab] = useState<"routes" | "buses" | "drivers" | "trips" | "delayed">("routes");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [routeId, setRouteId] = useState("all");
  const [vehicleId, setVehicleId] = useState("all");
  const [driverId, setDriverId] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ routeId, vehicleId, driverId });
      if (fromDate) qs.set("fromDate", fromDate);
      if (toDate) qs.set("toDate", toDate);
      const res = await fetch(`/api/transport/reports?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load transport reports");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load transport reports");
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, routeId, vehicleId, driverId]);

  useEffect(() => {
    void load();
  }, [load]);

  function exportCsv() {
    if (!data) return;
    if (tab === "routes") {
      downloadCsv(
        "transport-route-utilization.csv",
        ["Code", "Route", "Bus", "Driver", "Students", "Capacity", "Utilization %", "Trips", "Status"],
        data.routeUtilization.map((r) => [
          r.routeCode, r.routeName, r.vehicleRegNo, r.driverName,
          r.studentsCount, r.capacity, r.utilizationPct, r.tripsCount, r.active ? "Active" : "Inactive",
        ])
      );
    } else if (tab === "buses") {
      downloadCsv(
        "transport-bus-utilization.csv",
        ["Bus No", "Reg No", "Type", "Students", "Capacity", "Utilization %", "Status", "Trips", "Odo km"],
        data.busUtilization.map((b) => [
          b.busNumber, b.regNo, b.type, b.studentsAssigned, b.capacity, b.utilizationPct, b.status, b.tripsCount, b.odo,
        ])
      );
    } else if (tab === "drivers") {
      downloadCsv(
        "transport-driver-activity.csv",
        ["Emp ID", "Name", "Phone", "Licence Expiry", "Availability", "Bus", "Route", "Trips"],
        data.driverActivity.map((d) => [
          d.employeeId, d.name, d.phone, d.licenceExpiry, d.availabilityStatus, d.assignedVehicleRegNo, d.assignedRouteName, d.tripsInPeriod,
        ])
      );
    } else {
      downloadCsv(
        "transport-trips-history.csv",
        ["Date", "Shift", "Route", "Bus", "Driver", "Status", "Boarded", "Dropped"],
        data.tripHistory.map((t) => [
          t.date, t.shift, t.routeName, t.vehicleRegNo, t.driverName, t.status, t.boardedCount, t.droppedCount,
        ])
      );
    }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Transport Reports &amp; Analytics</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Filter by date range, route, bus, or driver and export operational transport CSV reports.
          </p>
        </div>
        <button type="button" className="btn pri sm" onClick={exportCsv} disabled={!data}>
          Export CSV
        </button>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}

      {data && (
        <div className="admin-kpi-grid">
          <DashboardCard icon="🚌" title="Active vs Inactive Buses" count={`${data.summary.activeBuses} / ${data.summary.inactiveOrMaintBuses}`} subtitle={`${data.summary.totalBuses} total fleet`} tone="green" />
          <DashboardCard icon="🚦" title="Filtered Trips / Delayed" count={`${data.summary.totalTrips} / ${data.summary.delayedTrips}`} subtitle="Across selected filters" tone={data.summary.delayedTrips > 0 ? "red" : "blue"} />
          <DashboardCard icon="👨‍🎓" title="Students Using Transport" count={data.summary.studentsUsingTransport} subtitle="Allocated across routes" />
        </div>
      )}

      <div className="panel">
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <label className="stack" style={{ gap: 4, fontSize: 12 }}>
            <span className="muted">From Date</span>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #d9d6ce" }} />
          </label>
          <label className="stack" style={{ gap: 4, fontSize: 12 }}>
            <span className="muted">To Date</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #d9d6ce" }} />
          </label>
          <label className="stack" style={{ gap: 4, fontSize: 12 }}>
            <span className="muted">Route</span>
            <select aria-label="Filter report by route" value={routeId} onChange={(e) => setRouteId(e.target.value)} style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #d9d6ce" }}>
              <option value="all">All Routes</option>
              {(data?.filters.routes || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
          <label className="stack" style={{ gap: 4, fontSize: 12 }}>
            <span className="muted">Bus</span>
            <select aria-label="Filter report by bus" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #d9d6ce" }}>
              <option value="all">All Buses</option>
              {(data?.filters.buses || []).map((b) => <option key={b.id} value={b.id}>{b.regNo}</option>)}
            </select>
          </label>
          <label className="stack" style={{ gap: 4, fontSize: 12 }}>
            <span className="muted">Driver</span>
            <select aria-label="Filter report by driver" value={driverId} onChange={(e) => setDriverId(e.target.value)} style={{ padding: "7px 10px", borderRadius: 6, border: "1px solid #d9d6ce" }}>
              <option value="all">All Drivers</option>
              {(data?.filters.drivers || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="admin-tabs" style={{ marginBottom: 0 }}>
        {[
          { id: "routes", label: "Route Utilization & Students" },
          { id: "buses", label: "Bus Utilization" },
          { id: "drivers", label: "Driver Activity" },
          { id: "trips", label: "Trip History" },
          { id: "delayed", label: "Delayed Trips" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={`admin-tab-btn ${tab === t.id ? "active" : ""}`}
            onClick={() => setTab(t.id as typeof tab)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="panel">
        <div className="admin-table-wrap">
          {loading && !data ? (
            <p className="muted">Generating report...</p>
          ) : tab === "routes" ? (
            <table>
              <thead>
                <tr><th>Code</th><th>Route</th><th>Bus</th><th>Driver</th><th>Students / Cap</th><th>Utilization</th><th>Trips</th><th>Status</th></tr>
              </thead>
              <tbody>
                {(data?.routeUtilization || []).map((r) => (
                  <tr key={r.routeId}>
                    <td>{r.routeCode}</td>
                    <td><b>{r.routeName}</b></td>
                    <td>{r.vehicleRegNo}</td>
                    <td>{r.driverName}</td>
                    <td>{r.studentsCount} / {r.capacity || "—"}</td>
                    <td><span className={`chip ${r.utilizationPct >= 90 ? "warn" : "ok"}`}>{r.utilizationPct}%</span></td>
                    <td>{r.tripsCount}</td>
                    <td>{r.active ? "Active" : "Inactive"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "buses" ? (
            <table>
              <thead>
                <tr><th>Bus</th><th>Type</th><th>Capacity</th><th>Assigned Students</th><th>Utilization</th><th>Trips</th><th>Odo</th><th>Status</th></tr>
              </thead>
              <tbody>
                {(data?.busUtilization || []).map((b) => (
                  <tr key={b.vehicleId}>
                    <td><span className="plate">{b.regNo}</span> <span className="muted">({b.busNumber})</span></td>
                    <td>{b.type}</td>
                    <td>{b.capacity}</td>
                    <td>{b.studentsAssigned}</td>
                    <td>{b.utilizationPct}%</td>
                    <td>{b.tripsCount}</td>
                    <td>{b.odo.toLocaleString("en-IN")} km</td>
                    <td><span className={`chip ${b.status === "Active" || b.status === "In Service" ? "ok" : "bad"}`}>{b.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "drivers" ? (
            <table>
              <thead>
                <tr><th>ID</th><th>Driver</th><th>Phone</th><th>License Expiry</th><th>Status</th><th>Bus</th><th>Route</th><th>Trips</th></tr>
              </thead>
              <tbody>
                {(data?.driverActivity || []).map((d) => (
                  <tr key={d.driverId}>
                    <td>{d.employeeId}</td>
                    <td><b>{d.name}</b></td>
                    <td>{d.phone}</td>
                    <td style={{ color: d.licenseExpired ? "#c12c2e" : undefined }}>{d.licenceExpiry}</td>
                    <td><span className="chip">{d.availabilityStatus}</span></td>
                    <td>{d.assignedVehicleRegNo}</td>
                    <td>{d.assignedRouteName}</td>
                    <td>{d.tripsInPeriod}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "trips" ? (
            <table>
              <thead>
                <tr><th>Date</th><th>Shift</th><th>Route</th><th>Bus</th><th>Driver</th><th>Boarded / Dropped</th><th>Status</th></tr>
              </thead>
              <tbody>
                {(data?.tripHistory || []).map((t) => (
                  <tr key={t.id}>
                    <td>{t.date}</td>
                    <td>{t.shift}</td>
                    <td><b>{t.routeName}</b></td>
                    <td>{t.vehicleRegNo}</td>
                    <td>{t.driverName}</td>
                    <td>{t.boardedCount} / {t.droppedCount}</td>
                    <td><span className="chip">{t.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table>
              <thead>
                <tr><th>Date</th><th>Shift</th><th>Route</th><th>Bus</th><th>Driver</th><th>Planned Window</th></tr>
              </thead>
              <tbody>
                {(data?.delayedTrips || []).map((t) => (
                  <tr key={t.id}>
                    <td>{t.date}</td>
                    <td>{t.shift}</td>
                    <td><b>{t.routeName}</b></td>
                    <td>{t.vehicleRegNo}</td>
                    <td>{t.driverName}</td>
                    <td>{t.scheduledStartTime} → {t.expectedArrivalTime}</td>
                  </tr>
                ))}
                {(data?.delayedTrips || []).length === 0 && (
                  <tr><td colSpan={6} className="muted">No delayed trips recorded for the selected filters.</td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
