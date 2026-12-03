"use client";
import { useEffect, useState, useCallback } from "react";

interface NotificationItem {
  id: string;
  category: "registration" | "driver" | "vehicle" | "alert" | "system";
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

interface AlertItem {
  id: string;
  kind: string;
  severity: number;
  message: string;
  vehicleRegNo: string | null;
  routeName: string | null;
  created_at: string;
  acked_at: string | null;
}

export default function AdminNotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = category === "all" ? "" : `?category=${encodeURIComponent(category)}`;
      const res = await fetch(`/api/admin/notifications${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load notifications");
      setNotifications(data.notifications || []);
      setAlerts(data.alerts || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    void load();
  }, [load]);

  async function markRead(id: string) {
    const res = await fetch("/api/admin/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, read: true }),
    });
    if (res.ok) {
      window.dispatchEvent(new Event("premia-admin-notifications-updated"));
      await load();
    }
  }

  async function markAllRead() {
    const res = await fetch("/api/admin/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      window.dispatchEvent(new Event("premia-admin-notifications-updated"));
      await load();
    }
  }

  async function ackAlert(alertId: string) {
    const res = await fetch("/api/admin/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alertId, ack: true }),
    });
    if (res.ok) {
      await load();
    }
  }

  const tabs = [
    { id: "all", label: "All" },
    { id: "registration", label: "New Registrations" },
    { id: "driver", label: "Driver Updates" },
    { id: "vehicle", label: "Vehicle Updates" },
    { id: "alert", label: "System Alerts" },
  ];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Notifications & Alerts</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            {unreadCount} unread notification(s) · Registrations, fleet updates, and compliance alerts.
          </p>
        </div>
        <button
          type="button"
          className="btn sm"
          disabled={unreadCount === 0}
          onClick={() => void markAllRead()}
        >
          Mark All Read
        </button>
      </div>

      <div className="admin-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`admin-tab-btn ${category === t.id ? "active" : ""}`}
            onClick={() => setCategory(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}

      <div className="panel">
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Admin Notifications</h3>
        {loading ? (
          <p className="muted">Loading notifications...</p>
        ) : notifications.length === 0 ? (
          <p className="muted">No notifications in this category.</p>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            {notifications.map((n) => (
              <div
                key={n.id}
                className="between"
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: n.read ? "1px solid #efede7" : "1px solid #4863aa",
                  background: n.read ? "#faf9f6" : "#eef2ff",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div className="row" style={{ gap: 8, marginBottom: 4 }}>
                    <span className="chip">{n.category}</span>
                    <b>{n.title}</b>
                    {!n.read && <span className="chip bad">Unread</span>}
                  </div>
                  <div style={{ fontSize: 13.5, color: "#32302c" }}>{n.message}</div>
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                    {new Date(n.createdAt).toLocaleString("en-IN")}
                  </div>
                </div>
                {!n.read && (
                  <button type="button" className="btn sm" onClick={() => void markRead(n.id)}>
                    Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Fleet & Compliance System Alerts</h3>
        <div className="admin-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Kind</th>
                <th>Details</th>
                <th>Vehicle / Route</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => (
                <tr key={a.id}>
                  <td><span className="chip">{a.kind}</span></td>
                  <td>{a.message}</td>
                  <td>
                    {a.vehicleRegNo || "—"} {a.routeName ? `· ${a.routeName}` : ""}
                  </td>
                  <td>
                    <span className={`chip ${a.acked_at ? "ok" : "warn"}`}>
                      {a.acked_at ? "Acknowledged" : "Open"}
                    </span>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    {!a.acked_at ? (
                      <button type="button" className="btn sm" onClick={() => void ackAlert(a.id)}>
                        Acknowledge
                      </button>
                    ) : (
                      <span className="muted" style={{ fontSize: 12 }}>Done</span>
                    )}
                  </td>
                </tr>
              ))}
              {alerts.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">No system alerts logged.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
