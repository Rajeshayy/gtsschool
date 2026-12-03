"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

interface Stop {
  id: string;
  name: string;
  time: string;
  pmTime: string;
}

interface RouteData {
  id: string;
  routeNo: number;
  routeCode?: string;
  name: string;
  startLocation?: string;
  endLocation?: string;
  stops: Stop[];
}

interface StudentData {
  id: string;
  name: string;
  cls: string;
  stop: string;
  parentName: string;
  parentPhone: string;
}

export default function DriverMyRoutePage() {
  const [route, setRoute] = useState<RouteData | null>(null);
  const [students, setStudents] = useState<StudentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchRoute() {
      try {
        const res = await fetch("/api/driver/me");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load route details");
        setRoute(json.route);
        setStudents(json.students || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error fetching route");
      } finally {
        setLoading(false);
      }
    }
    fetchRoute();
  }, []);

  if (loading) {
    return (
      <div className="panel" style={{ padding: 30, textAlign: "center" }}>
        <p className="muted">Loading assigned route details...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel" style={{ background: "#fef2f2", color: "#b42318", padding: 20 }}>
        {error}
      </div>
    );
  }

  if (!route) {
    return (
      <div className="panel" style={{ padding: 40, textAlign: "center" }}>
        <div style={{ fontSize: 48, marginBottom: 10 }}>🗺️</div>
        <h3 style={{ margin: "0 0 8px" }}>No Route Currently Assigned</h3>
        <p className="muted" style={{ margin: "0 auto 18px", maxWidth: 440 }}>
          You have not been assigned to a specific transport route yet. Please contact the Transport Administrator.
        </p>
        <Link href="/driver/dashboard" className="btn pri">
          Go to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22 }}>My Assigned Route</h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
            Scheduled bus stops, pickup/drop timings, and passenger student list.
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="chip" style={{ background: "#eff8ff", color: "#175cd3", fontWeight: 700, fontSize: 13 }}>
            {route.routeCode || `RT-${route.routeNo}`}
          </span>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{route.name}</span>
        </div>
      </div>

      {/* Stops Sequence Table */}
      <div className="panel" style={{ padding: 18 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Scheduled Stops Sequence ({route.stops.length} stops)</h3>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Stop #</th>
                <th>Stop Name</th>
                <th>AM Pickup</th>
                <th>PM Drop</th>
                <th>Assigned Students</th>
              </tr>
            </thead>
            <tbody>
              {route.stops.map((s, idx) => {
                const stopStudents = students.filter((st) => st.stop === s.name);
                return (
                  <tr key={s.id || idx}>
                    <td><b>{idx + 1}</b></td>
                    <td><b>{s.name}</b></td>
                    <td><span className="chip ok">{s.time} AM</span></td>
                    <td><span className="chip">{s.pmTime} PM</span></td>
                    <td>
                      {stopStudents.length > 0 ? (
                        <span style={{ fontWeight: 600 }}>{stopStudents.length} student(s)</span>
                      ) : (
                        <span className="muted">0</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Students Assigned to this Route */}
      <div className="panel" style={{ padding: 18 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Students on this Route ({students.length})</h3>
        {students.length === 0 ? (
          <p className="muted">No students assigned to this route yet.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Student Name</th>
                  <th>Class</th>
                  <th>Assigned Stop</th>
                  <th>Parent / Guardian</th>
                  <th>Contact Number</th>
                </tr>
              </thead>
              <tbody>
                {students.map((st) => (
                  <tr key={st.id}>
                    <td><b>{st.name}</b></td>
                    <td>{st.cls}</td>
                    <td><span className="chip">{st.stop}</span></td>
                    <td>{st.parentName}</td>
                    <td>
                      <a href={`tel:${st.parentPhone}`} style={{ color: "#4863aa", fontWeight: 600 }}>
                        {st.parentPhone}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
