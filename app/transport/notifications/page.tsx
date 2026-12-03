"use client";
import { useEffect, useState, useCallback } from "react";

interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export default function TransportNotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = category === "all" ? "" : `?category=${encodeURIComponent(category)}`;
      const res = await fetch(`/api/transport/notifications${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load notifications");
      setNotifications(data.notifications || []);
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

  async function markRead(id: string, read = true) {
    const res = await fetch("/api/transport/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, read }),
    });
    if (res.ok) {
      window.dispatchEvent(new Event("premia-transport-updated"));
      await load();
    }
  }

  async function markAllRead() {
    const res = await fetch("/api/transport/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      window.dispatchEvent(new Event("premia-transport-updated"));
      await load();
    }
  }

  const tabs = [
    { id: "all", label: "All Transport" },
    { id: "driver", label: "Driver Status" },
    { id: "maintenance", label: "Maintenance" },
    { id: "delay", label: "Trip Delays" },
    { id: "gps", label: "GPS" },
    { id: "route", label: "Route Changes" },
    { id: "alert", label: "Emergency / Alerts" },
  ];

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Transport Notifications</h2>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
            {unreadCount} unread notification(s) · Driver updates, delays, maintenance, route edits &amp; alerts.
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
        {loading ? (
          <p className="muted">Loading notifications...</p>
        ) : notifications.length === 0 ? (
          <p className="muted">No transport notifications in this category.</p>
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
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => void markRead(n.id, !n.read)}
                >
                  {n.read ? "Mark Unread" : "Mark Read"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
