"use client";
import { useEffect, useState, useCallback } from "react";
import { DashboardCard } from "@/components/admin/DashboardCard";

interface ReportsResponse {
  generatedAt: string;
  summary: {
    totalStudents: number;
    activeStudents: number;
    unassignedStudents: number;
    totalDrivers: number;
    activeDrivers: number;
    totalVehicles: number;
    activeVehicles: number;
    activeRoutes: number;
    totalUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    totalTrips: number;
  };
  routesFilterOptions: { id: string; name: string }[];
  studentsByRoute: {
    routeId: string;
    routeName: string;
    active: boolean;
    vehicleRegNo: string;
    driverName: string;
    stopsCount: number;
    activeStudents: number;
    totalStudents: number;
    capacity: number;
    utilizationPct: number;
  }[];
  driverReports: {
    id: string;
    name: string;
    phone: string;
    licenceNo: string;
    licenceExpiry: string;
    licenceDaysLeft: number;
    policeVerified: string;
    vehicleRegNo: string;
    routeName: string;
    tripsCount: number;
    active: boolean;
  }[];
  vehicleReports: {
    id: string;
    regNo: string;
    type: string;
    ownership: string;
    capacity: number;
    driverName: string;
    routeName: string;
    odo: number;
    fcExpiry: string;
    insuranceExpiry: string;
    active: boolean;
    openMaintenance: number;
    fuelLogsCount: number;
  }[];
  userSummaryByRole: {
    role: string;
    total: number;
    active: number;
    inactive: number;
  }[];
  usersList: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    phone: string;
    active: boolean;
    createdAt: string;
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

export default function AdminReportsPage() {
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [tab, setTab] = useState<"routes" | "drivers" | "vehicles" | "users">("routes");
  const [routeId, setRouteId] = useState("all");
  const [role, setRole] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ routeId, role });
      const res = await fetch(`/api/admin/reports?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load reports");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load reports");
    } finally {
      setLoading(false);
    }
  }, [routeId, role]);

  useEffect(() => {
    void load();
  }, [load]);

  function exportCurrentCsv() {
    if (!data) return;
    if (tab === "routes") {
      downloadCsv(
        "premia-route-utilization-report.csv",
        ["Route", "Vehicle", "Driver", "Stops", "Active Students", "Capacity", "Utilization %", "Status"],
        data.studentsByRoute.map((r) => [
          r.routeName,
          r.vehicleRegNo,
          r.driverName,
          r.stopsCount,
          r.activeStudents,
          r.capacity,
          r.utilizationPct,
          r.active ? "Active" : "Inactive",
        ])
      );
    } else if (tab === "drivers") {
      downloadCsv(
        "premia-drivers-report.csv",
        ["Name", "Phone", "Licence No", "Licence Expiry", "Vehicle", "Route", "Trips", "Status"],
        data.driverReports.map((d) => [
          d.name,
          d.phone,
          d.licenceNo,
          d.licenceExpiry,
          d.vehicleRegNo,
          d.routeName,
          d.tripsCount,
          d.active ? "Active" : "Inactive",
        ])
      );
    } else if (tab === "vehicles") {
      downloadCsv(
        "premia-vehicles-report.csv",
        ["Vehicle RegNo", "Type", "Capacity", "Driver", "Route", "Odometer km", "Open Maintenance", "Status"],
        data.vehicleReports.map((v) => [
          v.regNo,
          v.type,
          v.capacity,
          v.driverName,
          v.routeName,
          v.odo,
          v.openMaintenance,
          v.active ? "Active" : "Inactive",
        ])
      );
    } else {
      downloadCsv(
        "premia-users-report.csv",
        ["Name", "Email", "Role", "Phone", "Status"],
        data.usersList.map((u) => [u.fullName, u.email, u.role, u.phone, u.active ? "Active" : "Inactive"])
      );
    }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Transport Reports</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            Real-time operational analytics calculated from Premia Academy transport database.
          </p>
        </div>
        <button type="button" className="btn pri sm" onClick={exportCurrentCsv} disabled={!data}>
          Export CSV
        </button>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}

      {data && (
        <div className="admin-kpi-grid">
          <DashboardCard
            icon="👨‍🎓"
            title="Active / Total Students"
            count={`${data.summary.activeStudents} / ${data.summary.totalStudents}`}
            subtitle={`${data.summary.unassignedStudents} unassigned`}
          />
          <DashboardCard
            icon="🚌"
            title="Active Fleet Utilization"
            count={`${data.summary.activeVehicles} / ${data.summary.totalVehicles}`}
            subtitle={`${data.summary.activeRoutes} active routes`}
            tone="green"
          />
          <DashboardCard
            icon="👥"
            title="Active vs Inactive Users"
            count={`${data.summary.activeUsers} / ${data.summary.inactiveUsers}`}
            subtitle={`${data.summary.totalUsers} total portal accounts`}
            tone="amber"
          />
        </div>
      )}

      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="admin-tabs" style={{ marginBottom: 0 }}>
          <button type="button" className={`admin-tab-btn ${tab === "routes" ? "active" : ""}`} onClick={() => setTab("routes")}>
            Students by Route & Utilization
          </button>
          <button type="button" className={`admin-tab-btn ${tab === "drivers" ? "active" : ""}`} onClick={() => setTab("drivers")}>
            Driver Report
          </button>
          <button type="button" className={`admin-tab-btn ${tab === "vehicles" ? "active" : ""}`} onClick={() => setTab("vehicles")}>
            Vehicle Report
          </button>
          <button type="button" className={`admin-tab-btn ${tab === "users" ? "active" : ""}`} onClick={() => setTab("users")}>
            Active / Inactive Users
          </button>
        </div>

        <div className="row" style={{ gap: 8 }}>
          {tab === "routes" && data && (
            <select
              aria-label="Filter route report"
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
            >
              <option value="all">All Routes</option>
              {data.routesFilterOptions.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          )}
          {tab === "users" && (
            <select
              aria-label="Filter users report by role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #d9d6ce" }}
            >
              <option value="all">All Roles</option>
              <option value="admin">Admin</option>
              <option value="ops">Transport Manager</option>
              <option value="driver">Driver</option>
              <option value="parent">Parent</option>
            </select>
          )}
        </div>
      </div>

      {loading && !data ? (
        <div className="panel">Generating reports...</div>
      ) : (
        <div className="panel">
          <div className="admin-table-wrap">
            {tab === "routes" && (
              <table>
                <thead>
                  <tr>
                    <th>Route</th>
                    <th>Vehicle</th>
                    <th>Driver</th>
                    <th>Stops</th>
                    <th>Students / Capacity</th>
                    <th>Utilization</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.studentsByRoute || []).map((r) => (
                    <tr key={r.routeId}>
                      <td><b>{r.routeName}</b></td>
                      <td>{r.vehicleRegNo}</td>
                      <td>{r.driverName}</td>
                      <td>{r.stopsCount}</td>
                      <td>{r.activeStudents} / {r.capacity || "—"}</td>
                      <td>
                        <span className={`chip ${r.utilizationPct >= 90 ? "warn" : "ok"}`}>
                          {r.utilizationPct}%
                        </span>
                      </td>
                      <td>{r.active ? "Active" : "Inactive"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === "drivers" && (
              <table>
                <thead>
                  <tr>
                    <th>Driver</th>
                    <th>Phone</th>
                    <th>License No.</th>
                    <th>License Expiry</th>
                    <th>Assigned Vehicle</th>
                    <th>Route</th>
                    <th>Trips Logged</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.driverReports || []).map((d) => (
                    <tr key={d.id}>
                      <td><b>{d.name}</b></td>
                      <td>{d.phone}</td>
                      <td>{d.licenceNo || "—"}</td>
                      <td>
                        {d.licenceExpiry} ({d.licenceDaysLeft}d)
                      </td>
                      <td>{d.vehicleRegNo}</td>
                      <td>{d.routeName}</td>
                      <td>{d.tripsCount}</td>
                      <td><span className={`chip ${d.active ? "ok" : "bad"}`}>{d.active ? "Active" : "Inactive"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === "vehicles" && (
              <table>
                <thead>
                  <tr>
                    <th>Vehicle Reg</th>
                    <th>Type</th>
                    <th>Capacity</th>
                    <th>Driver</th>
                    <th>Route</th>
                    <th>Odometer</th>
                    <th>Open Maint.</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.vehicleReports || []).map((v) => (
                    <tr key={v.id}>
                      <td><span className="plate">{v.regNo}</span></td>
                      <td>{v.type}</td>
                      <td>{v.capacity}</td>
                      <td>{v.driverName}</td>
                      <td>{v.routeName}</td>
                      <td>{v.odo.toLocaleString("en-IN")} km</td>
                      <td>{v.openMaintenance}</td>
                      <td><span className={`chip ${v.active ? "ok" : "bad"}`}>{v.active ? "Active" : "Workshop/Inactive"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === "users" && (
              <div className="stack" style={{ gap: 14 }}>
                <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                  {(data?.userSummaryByRole || []).map((r) => (
                    <div key={r.role} className="panel" style={{ padding: "8px 14px", background: "#faf9f6" }}>
                      <b style={{ textTransform: "uppercase", fontSize: 12 }}>{r.role}</b>: {r.total} total (
                      {r.active} active, {r.inactive} inactive)
                    </div>
                  ))}
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Phone</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.usersList || []).map((u) => (
                      <tr key={u.id}>
                        <td><b>{u.fullName}</b></td>
                        <td>{u.email}</td>
                        <td><span className="chip">{u.role}</span></td>
                        <td>{u.phone || "—"}</td>
                        <td><span className={`chip ${u.active ? "ok" : "bad"}`}>{u.active ? "Active" : "Inactive"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
