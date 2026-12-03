"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { TRANSPORT_NAV_ITEMS } from "@/lib/transport/navigation";
import { DashboardCard } from "@/components/admin/DashboardCard";
import { VehicleDocumentAlerts } from "@/components/transport/VehicleDocumentAlerts";

interface DashboardData {
  today: string;
  stats: { totalStudents: number; totalDrivers: number; totalUsers: number; externalUsers: number; totalVehicles: number; activeVehicles: number; maintenanceVehicles: number; availableDrivers: number; activeRoutes: number; activeTrips: number; openAlerts: number; unreadNotifications: number };
  routes: { id: string; name: string; vehicleRegNo: string; driverName: string; studentCount: number; capacity: number; active: boolean }[];
  recentActivity: { id: string; title: string; description: string; actor: string; createdAt: string }[];
  notifications: { id: string; title: string; message: string; read: boolean }[];
}
export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { const res = await fetch("/api/admin/dashboard", { cache: "no-store" }); const json = await res.json(); if (!res.ok) throw Error(json.error || "Unable to load dashboard."); setData(json); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to load dashboard."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); const refresh = () => void load(); window.addEventListener("premia-transport-updated", refresh); return () => window.removeEventListener("premia-transport-updated", refresh); }, [load]);
  const s = data?.stats;
  const count = (value?: number) => data ? value ?? 0 : "—";
  return <div className="stack" style={{ gap: 20 }}>
    <section className="portal-highlight row between">
      <div><h1>Super Admin Command Center</h1><p className="sub">The Premia Academy · School &amp; Transport Operations · {data?.today || "Today"}</p></div>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <Link href="/admin/users" className="btn sm">Manage Users</Link>
        <Link href="/transport/calendar" className="btn sm">Calendar</Link>
        <Link href="/admin/monthly-transport-reports" className="btn sm">Monthly Email Reports</Link>
        <button className="btn sm" disabled={loading} onClick={() => void load()}>{loading ? "Refreshing…" : "Refresh"}</button>
      </div>
    </section>
    {error && <div role="alert" className="panel" style={{ color: "#991b1b" }}>{error} <button className="btn sm" onClick={() => void load()}>Retry</button></div>}
    <VehicleDocumentAlerts />
    <div className="admin-kpi-grid">
      <DashboardCard title="Students" count={count(s?.totalStudents)} icon="👨‍🎓" subtitle="Active student directory" href="/admin/students" />
      <DashboardCard title="System Users" count={count(s?.totalUsers)} icon="👥" subtitle="Accounts and permissions" href="/admin/users" />
      <DashboardCard title="Drivers Available" count={count(s?.availableDrivers)} icon="👨‍✈️" subtitle={`${s?.totalDrivers || 0} active drivers`} href="/transport/drivers" tone="green" />
      <DashboardCard title="Transport Supervisors" count={count(s?.externalUsers)} icon="🔐" subtitle="Active restricted logins" href="/transport/external-users" />
      <DashboardCard title="Active Vehicles" count={count(s?.activeVehicles)} icon="🚌" subtitle={`${s?.totalVehicles || 0} registered · ${s?.maintenanceVehicles || 0} in maintenance`} href="/transport/buses" tone="green" />
      <DashboardCard title="Active Routes" count={count(s?.activeRoutes)} icon="🛣️" subtitle="Transport route network" href="/transport/routes" tone="amber" />
      <DashboardCard title="Running Trips" count={count(s?.activeTrips)} icon="🚦" subtitle="Today's active journeys" href="/transport/trips" />
      <DashboardCard title="Open Alerts" count={count(s?.openAlerts)} icon="⚠️" subtitle={`${s?.unreadNotifications || 0} unread notifications`} href="/transport/alerts" tone={s?.openAlerts ? "red" : "green"} />
    </div>
    <section className="panel" aria-labelledby="transport-features-title">
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 16 }}><div><h2 id="transport-features-title" style={{ margin: 0, fontSize: 18 }}>Transport Management</h2><p className="muted" style={{ margin: "5px 0 0" }}>Full access to transport operations, supervisor accounts, documents, and settings.</p></div><span className="chip ok">Full Super Admin access</span></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>{TRANSPORT_NAV_ITEMS.map(item => <Link key={item.href} href={item.href} className="btn" style={{ display: "flex", justifyContent: "flex-start", gap: 10, padding: "12px 14px", whiteSpace: "normal", textAlign: "left" }}><span aria-hidden="true">{item.icon}</span>{item.href === "/transport/dashboard" ? "Transport Dashboard" : item.label}</Link>)}</div>
    </section>
    <section className="panel"><div className="row" style={{ justifyContent: "space-between", gap: 10 }}><h2 style={{ fontSize: 18 }}>Transport Routes &amp; Capacity</h2><Link href="/transport/routes" className="btn sm">Manage Routes</Link></div><div className="admin-table-wrap"><table><thead><tr><th>Route</th><th>Vehicle</th><th>Driver</th><th>Students / Seats</th><th>Status</th></tr></thead><tbody>{data?.routes.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.vehicleRegNo}</td><td>{r.driverName}</td><td>{r.studentCount} / {r.capacity || "—"}</td><td><span className={`chip ${r.active ? "ok" : ""}`}>{r.active ? "Active" : "Inactive"}</span></td></tr>)}{!data?.routes.length && <tr><td colSpan={5}>{loading ? "Loading routes…" : "No routes yet. Create a route to begin transport planning."}</td></tr>}</tbody></table></div></section>
    <div className="admin-two-col"><section className="panel"><h2 style={{ fontSize: 18 }}>Recent Activity</h2>{data?.recentActivity.map(a => <div key={a.id} style={{ padding: "12px 0", borderBottom: "1px solid #e3e8f0" }}><strong>{a.title}</strong><p style={{ margin: "4px 0" }}>{a.description}</p><span className="muted" style={{ fontSize: 12 }}>{a.actor} · {new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span></div>)}{!data?.recentActivity.length && <p className="muted">No recent activity.</p>}</section><section className="panel"><div className="row" style={{ justifyContent: "space-between" }}><h2 style={{ fontSize: 18 }}>System Notifications</h2><Link href="/admin/notifications" className="btn sm">All Notifications</Link></div>{data?.notifications.map(n => <div key={n.id} style={{ padding: "12px 0", borderBottom: "1px solid #e3e8f0" }}><strong>{n.title}</strong><p style={{ marginBottom: 0 }}>{n.message}</p></div>)}{!data?.notifications.length && <p className="muted">No notifications.</p>}</section></div>
  </div>;
}
