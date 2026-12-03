"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

interface StudentItem {
  id: string;
  name: string;
  cls: string;
  stop: string;
  parentName: string;
  parentPhone: string;
  rfid?: string;
}

export default function DriverAttendancePage() {
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [route, setRoute] = useState<{ name: string; routeCode?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const res = await fetch("/api/driver/me");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load attendance");
        setStudents(json.students || []);
        setRoute(json.route);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error loading attendance");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22 }}>Student Attendance & Manifest</h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
            Assigned passengers for route: <b>{route ? route.name : "Unassigned"}</b>
          </p>
        </div>
        <Link href="/driver/dashboard" className="btn pri">
          Live NFC Tap Attendance
        </Link>
      </div>

      {loading && <div className="panel" style={{ padding: 24, textAlign: "center" }}>Loading passenger list...</div>}
      {error && <div className="panel" style={{ background: "#fef2f2", color: "#b42318", padding: 16 }}>{error}</div>}

      {!loading && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
            <div className="panel" style={{ padding: 16 }}>
              <div className="muted" style={{ fontSize: 12 }}>Total Students</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{students.length}</div>
            </div>
            <div className="panel" style={{ padding: 16 }}>
              <div className="muted" style={{ fontSize: 12 }}>NFC Card Enabled</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: "#027a48" }}>
                {students.filter((s) => s.rfid).length}
              </div>
            </div>
            <div className="panel" style={{ padding: 16 }}>
              <div className="muted" style={{ fontSize: 12 }}>Assigned Route</div>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4, color: "#175cd3" }}>
                {route?.routeCode || "RT"} · {route?.name || "Active Route"}
              </div>
            </div>
          </div>

          <div className="panel" style={{ padding: 18 }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Assigned Student Manifest ({students.length})</h3>
            {students.length === 0 ? (
              <p className="muted">No students assigned to your route.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Student Name</th>
                      <th>Class</th>
                      <th>Boarding Stop</th>
                      <th>Parent Name</th>
                      <th>Parent Phone</th>
                      <th>NFC Card</th>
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
                        <td>
                          <span className={`chip ${st.rfid ? "ok" : ""}`}>
                            {st.rfid ? `Active (${st.rfid})` : "Manual Only"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
