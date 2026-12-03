"use client";
import { PortalLogo } from "@/components/PortalLogo";
import { useCallback, useEffect, useState } from "react";
import type { DailyReportRow } from "@/lib/db/types";

export default function DailyArrivalReportPage() {
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("08:00");
  const [rows, setRows] = useState<DailyReportRow[]>([]);
  const [operatorRows, setStaffRows] = useState<{ role: string; name: string; status: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const d = data.today;
    setDate(d);
    setStartTime(data.school?.startTime || "08:00");

    const existing = (data.reports || []).find((r: { date: string }) => r.date === d);
    if (existing) {
      setRows(existing.rows);
      setStaffRows(existing.operatorRows || []);
      return;
    }

    // Build live rows from routes, vehicles, drivers, students & today's AM trips
    const generated: DailyReportRow[] = (data.routes || []).map((rt: { id: string; routeNo: number; name: string; vehicleId: string | null; additionalPassengers: number }) => {
      const v = (data.vehicles || []).find((x: { id: string }) => x.id === rt.vehicleId);
      const drv = (data.drivers || []).find((x: { id: string }) => x.id === v?.driverId);
      const stu = (data.students || []).filter((s: { routeId: string; active: boolean }) => s.active && s.routeId === rt.id);
      const trip = (data.trips || []).find((t: { date: string; routeId: string; shift: string }) => t.date === d && t.routeId === rt.id && t.shift === "AM");
      const present = trip
        ? Object.values(trip.log || {}).filter((e: unknown) => Boolean((e as { boardAt?: string }).boardAt)).length
        : Math.max(0, stu.length - 1);

      return {
        routeId: rt.id,
        routeNo: rt.routeNo,
        routeName: rt.name,
        driverName: drv?.name || "Unassigned",
        attendant: v?.attendant || "—",
        isHired: v?.ownership === "Hire",
        kmReading: v?.odo || 0,
        arrivalTime: trip?.endedAt
          ? new Date(trip.endedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })
          : "07:50",
        totalStudents: stu.length,
        presentStudents: present,
        absentStudents: Math.max(0, stu.length - present),
        totalAdditionalPassengers: rt.additionalPassengers || 0,
        presentAdditionalPassengers: rt.additionalPassengers || 0,
        remarks: "",
      };
    });
    setRows(generated);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  function updateCell(idx: number, field: keyof DailyReportRow, val: string | number) {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, [field]: val };
        if (field === "presentStudents") {
          const p = Math.min(r.totalStudents, Math.max(0, Number(val) || 0));
          next.presentStudents = p;
          next.absentStudents = Math.max(0, r.totalStudents - p);
        }
        return next;
      })
    );
  }

  async function saveReport() {
    setSaving(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, rows, operatorRows }),
      });
      if (res.ok) notify("Daily arrival report saved");
    } finally {
      setSaving(false);
    }
  }

  function downloadCsv() {
    const head = ["S.No", "R.No", "Driver Name", "Bus Attender", "KM Reading", "Bus arrival timing", "Total students", "Students Present", "Students Absent", "Total Additional Passengers", "Present Additional Passengers", "Remarks"];
    const body = rows.map((r, i) => [
      i + 1, r.routeNo, r.driverName, r.attendant, r.kmReading, r.arrivalTime, r.totalStudents, r.presentStudents, r.absentStudents, r.totalAdditionalPassengers, r.presentAdditionalPassengers, r.remarks,
    ]);
    const csv = "\ufeff" + [
      [`Buses Today Arrival report & Student Attendance (${date}) – The Premia Academy`],
      head,
      ...body,
    ].map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `GTS_Daily_Arrival_Report_${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function shareWhatsApp() {
    const totStu = rows.reduce((s, r) => s + r.totalStudents, 0);
    const preStu = rows.reduce((s, r) => s + r.presentStudents, 0);
    const lateCount = rows.filter((r) => r.arrivalTime > startTime).length;
    const summary = `The Premia Academy · Daily Arrival Report (${date})\nBuses: ${rows.length} | Students Present: ${preStu}/${totStu} | Late buses: ${lateCount}\n` +
      rows.map((r) => `R${r.routeNo} (${r.driverName}): ${r.arrivalTime} · ${r.presentStudents}/${r.totalStudents}`).join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, "_blank", "noopener,noreferrer");
  }

  const totStu = rows.reduce((s, r) => s + r.totalStudents, 0);
  const preStu = rows.reduce((s, r) => s + r.presentStudents, 0);
  const absStu = rows.reduce((s, r) => s + r.absentStudents, 0);
  const totTea = rows.reduce((s, r) => s + r.totalAdditionalPassengers, 0);
  const preTea = rows.reduce((s, r) => s + r.presentAdditionalPassengers, 0);
  const lateBuses = rows.filter((r) => r.arrivalTime > startTime).length;

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Daily arrival report</h1>
          <p className="sub">The Premia Academy · {date} · edit any cell and save, export Excel, or share on WhatsApp</p>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={shareWhatsApp}>Share on WhatsApp</button>
          <button type="button" className="btn" onClick={downloadCsv}>Download Excel</button>
          <button type="button" className="btn pri" onClick={saveReport} disabled={saving}>
            {saving ? "Saving…" : "Save report"}
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="stat"><span>Buses</span><b>{rows.length}</b></div>
        <div className="stat"><span>Students present</span><b>{preStu} / {totStu}</b></div>
        <div className="stat"><span>Students absent</span><b>{absStu}</b></div>
        <div className="stat"><span>Buses arrived late</span><b style={{ color: lateBuses > 0 ? "var(--red)" : undefined }}>{lateBuses}</b></div>
        <div className="stat"><span>Additional Passengers present</span><b>{preTea} / {totTea}</b></div>
      </div>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 16px", background: "#fff", borderBottom: "3px solid var(--blue)" }}>
          <PortalLogo alt="Premia" style={{ width: "auto", height: 38 }} />
          <b style={{ fontSize: 16 }}>Buses Today Arrival report &amp; Student Attendance ({date})</b>
          <span className="muted" style={{ fontSize: 12 }}>Transport by Goutham Transport Solutions LLP</span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>S.No</th><th>R.No</th><th>Driver Name</th><th>Bus Attender</th>
                <th>KM Reading</th><th>Bus arrival timing</th>
                <th>Total students</th><th>Students Present</th><th>Students Absent</th>
                <th>Total Additional Passengers</th><th>Present Additional Passengers</th><th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const isLate = r.arrivalTime > startTime;
                return (
                  <tr key={r.routeId}>
                    <td>{idx + 1}</td>
                    <td>{r.routeNo}</td>
                    <td style={{ color: r.isHired ? "var(--bad)" : undefined, fontWeight: r.isHired ? 600 : 500 }}>
                      {r.driverName} {r.isHired && "(Hire)"}
                    </td>
                    <td>{r.attendant}</td>
                    <td>
                      <input type="number" value={r.kmReading} onChange={(e) => updateCell(idx, "kmReading", Number(e.target.value))} style={{ width: 90, padding: "4px 6px" }} />
                    </td>
                    <td>
                      <input
                        type="time"
                        value={r.arrivalTime}
                        onChange={(e) => updateCell(idx, "arrivalTime", e.target.value)}
                        style={{ width: 105, padding: "4px 6px", color: isLate ? "var(--bad)" : undefined, fontWeight: isLate ? 700 : 400 }}
                      />
                    </td>
                    <td>{r.totalStudents}</td>
                    <td>
                      <input type="number" value={r.presentStudents} onChange={(e) => updateCell(idx, "presentStudents", Number(e.target.value))} style={{ width: 65, padding: "4px 6px" }} />
                    </td>
                    <td style={{ color: r.absentStudents > 0 ? "var(--warn)" : undefined }}>{r.absentStudents}</td>
                    <td>{r.totalAdditionalPassengers}</td>
                    <td>
                      <input type="number" value={r.presentAdditionalPassengers} onChange={(e) => updateCell(idx, "presentAdditionalPassengers", Number(e.target.value))} style={{ width: 65, padding: "4px 6px" }} />
                    </td>
                    <td>
                      <input type="text" placeholder="Remarks…" value={r.remarks} onChange={(e) => updateCell(idx, "remarks", e.target.value)} style={{ width: 130, padding: "4px 6px" }} />
                    </td>
                  </tr>
                );
              })}
              <tr style={{ background: "var(--sunk)", fontWeight: 700 }}>
                <td colSpan={6} style={{ textAlign: "right" }}>TOTAL</td>
                <td>{totStu}</td>
                <td>{preStu}</td>
                <td>{absStu}</td>
                <td>{totTea}</td>
                <td>{preTea}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style={{ padding: "12px 16px", borderTop: "1px solid var(--line)" }}>
          <div className="row between" style={{ marginBottom: 8 }}>
            <b>Staff today</b>
            <button
              type="button"
              className="btn sm"
              onClick={() => setStaffRows([...operatorRows, { role: "Driver", name: "", status: "Present" }])}
            >
              + Add row
            </button>
          </div>
          {operatorRows.map((s, i) => (
            <div key={i} className="row" style={{ marginBottom: 6 }}>
              <input placeholder="Role (Driver / Attender)" value={s.role} onChange={(e) => setStaffRows(operatorRows.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
              <input placeholder="Staff name" value={s.name} onChange={(e) => setStaffRows(operatorRows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input placeholder="Status (Leave / Relief)" value={s.status} onChange={(e) => setStaffRows(operatorRows.map((x, j) => (j === i ? { ...x, status: e.target.value } : x)))} />
            </div>
          ))}
        </div>
      </section>

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
