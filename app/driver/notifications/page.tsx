"use client";
import { useEffect, useState } from "react";

interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  timestamp: string;
  read?: boolean;
}

export default function DriverNotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadNotifications() {
      try {
        const res = await fetch("/api/driver/me");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load notifications");
        setNotifications(json.notifications || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error loading notifications");
      } finally {
        setLoading(false);
      }
    }
    loadNotifications();
  }, []);

  function formatTime(iso?: string) {
    if (!iso) return "Today";
    return new Date(iso).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    });
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 22 }}>Driver Notifications & Alerts</h2>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
          Official updates from GTS Operations, school administration, and vehicle maintenance team.
        </p>
      </div>

      {loading && <div className="panel" style={{ padding: 24, textAlign: "center" }}>Loading notifications...</div>}
      {error && <div className="panel" style={{ background: "#fef2f2", color: "#b42318", padding: 16 }}>{error}</div>}

      {!loading && notifications.length === 0 && (
        <div className="panel" style={{ padding: 40, textAlign: "center" }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>🔔</div>
          <h3 style={{ margin: "0 0 6px" }}>No New Notifications</h3>
          <p className="muted" style={{ margin: 0 }}>
            You are all caught up! Route notices and school announcements will appear here.
          </p>
        </div>
      )}

      {!loading && notifications.length > 0 && (
        <div className="stack" style={{ gap: 12 }}>
          {notifications.map((n) => (
            <div
              key={n.id}
              className="panel"
              style={{
                padding: 16,
                borderLeft: n.category === "alert" ? "4px solid #c12c2e" : "4px solid #4863aa",
              }}
            >
              <div className="between" style={{ marginBottom: 4 }}>
                <b style={{ fontSize: 15 }}>{n.title}</b>
                <span className="muted" style={{ fontSize: 12 }}>{formatTime(n.timestamp)}</span>
              </div>
              <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "#444" }}>{n.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
