"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

interface TripItem {
  id: string;
  date: string;
  shift: string;
  routeId: string;
  vehicleId: string;
  startedAt?: string | null;
  endedAt?: string | null;
  status?: string;
  log?: Record<string, { boardAt?: string; dropAt?: string; status?: string }>;
}

export default function DriverTripsPage() {
  const [trips, setTrips] = useState<TripItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchTrips() {
      try {
        const res = await fetch("/api/driver/me");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load trips");
        setTrips(json.trips || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error fetching trips");
      } finally {
        setLoading(false);
      }
    }
    fetchTrips();
  }, []);

  function formatTime(iso?: string | null) {
    if (!iso) return "—";
    return new Date(iso).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    });
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22 }}>My Trip Logs</h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
            Past and current trip execution logs, start/end timestamps, and passenger counts.
          </p>
        </div>
        <Link href="/driver/dashboard" className="btn pri">
          Live Trip Dashboard
        </Link>
      </div>

      {loading && <div className="panel" style={{ padding: 24, textAlign: "center" }}>Loading trip logs...</div>}
      {error && <div className="panel" style={{ background: "#fef2f2", color: "#b42318", padding: 16 }}>{error}</div>}

      {!loading && !error && trips.length === 0 && (
        <div className="panel" style={{ padding: 40, textAlign: "center" }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>⏱️</div>
          <h3 style={{ margin: "0 0 6px" }}>No Trips Recorded Yet</h3>
          <p className="muted" style={{ margin: "0 0 16px" }}>
            When you conduct school pickup and drop trips, your trip logs and timestamps will appear here.
          </p>
          <Link href="/driver/dashboard" className="btn pri">
            Start Today&apos;s Trip
          </Link>
        </div>
      )}

      {!loading && trips.length > 0 && (
        <div className="panel" style={{ padding: 18 }}>
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Shift</th>
                  <th>Started At</th>
                  <th>Ended At</th>
                  <th>Students Handled</th>
                  <th>Trip Status</th>
                </tr>
              </thead>
              <tbody>
                {trips.map((t) => {
                  const studentKeys = Object.keys(t.log || {});
                  const isRunning = Boolean(t.startedAt && !t.endedAt);
                  return (
                    <tr key={t.id}>
                      <td><b>{t.date}</b></td>
                      <td>
                        <span className={`chip ${t.shift === "AM" ? "ok" : ""}`}>
                          {t.shift === "AM" ? "Morning Pickup (AM)" : "Afternoon Drop (PM)"}
                        </span>
                      </td>
                      <td>{formatTime(t.startedAt)}</td>
                      <td>{formatTime(t.endedAt)}</td>
                      <td><b>{studentKeys.length} students</b></td>
                      <td>
                        <span
                          className="chip"
                          style={{
                            background: isRunning ? "#eff8ff" : t.endedAt ? "#ecfdf3" : "#fef3f2",
                            color: isRunning ? "#175cd3" : t.endedAt ? "#027a48" : "#b42318",
                            fontWeight: 700,
                          }}
                        >
                          {isRunning ? "RUNNING NOW" : t.endedAt ? "COMPLETED" : "SCHEDULED"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
