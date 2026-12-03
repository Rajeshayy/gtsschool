"use client";
import { useEffect, useRef, useState } from "react";
import type { AttendancePersonType } from "@/lib/transport/attendance";

interface AttendanceDetails {
  person: { personName: string; code: string; departmentOrClass: string; active: boolean };
  from: string;
  to: string;
  summary: { calendarDays: number; recorded: number; present: number; absent: number; late: number; leave: number; unmarked: number; attendanceRate: number | null };
  days: { date: string; status: string; remarks: string; recordedBy: string | null; updatedAt: string | null }[];
  trips: { id: string; date: string; shift: string; routeName: string; vehicle: string; status: string; startAt: string | null; endAt: string | null; pickup: string | null; drop: string | null }[];
}

const time = (value: string | null) => value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "—";

export function AttendanceDetailsModal({ personType, personId, label, onClose }: {
  personType: AttendancePersonType;
  personId: string;
  label: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [range, setRange] = useState({ from, to });
  const [status, setStatus] = useState("all");
  const [data, setData] = useState<AttendanceDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const current = dialog.current;
    current?.showModal();
    return () => current?.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setData(null);
    fetch(`/api/attendance/${personType}/${encodeURIComponent(personId)}?${new URLSearchParams(range)}`, { signal: controller.signal, cache: "no-store" })
      .then(async res => { const json = await res.json(); if (!res.ok) throw Error(json.error || "Unable to load attendance."); setData(json); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [personType, personId, range]);
  return <dialog ref={dialog} className="modal" aria-labelledby="attendance-detail-title" onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }} style={{ width: "min(1050px, 95vw)", maxHeight: "90vh", overflowY: "auto", margin: "auto" }}>
    <div className="between" style={{ gap: 12 }}><div><h2 id="attendance-detail-title" style={{ margin: 0, fontSize: 20 }}>{label} · Attendance</h2><p className="muted" style={{ margin: "5px 0" }}>{personType.charAt(0).toUpperCase() + personType.slice(1)}{data ? ` · ${data.person.code} · ${data.person.departmentOrClass}${data.person.active ? "" : " · Inactive"}` : ""}</p></div><button className="btn sm" type="button" onClick={onClose} aria-label="Close attendance details">✕</button></div>
    <form className="row" style={{ flexWrap: "wrap", gap: 12, margin: "16px 0" }} onSubmit={event => { event.preventDefault(); setRange({ from, to }); }}>
      <label>From <input required type="date" value={from} max={to || today} onChange={event => setFrom(event.target.value)} /></label>
      <label>To <input required type="date" value={to} min={from} max={today} onChange={event => setTo(event.target.value)} /></label>
      <button className="btn pri" disabled={loading}>Show History</button>
      <label>Status <select value={status} onChange={event => setStatus(event.target.value)}><option value="all">All Statuses</option>{["Present", "Absent", "Late", "Leave", "Unmarked"].map(item => <option key={item}>{item}</option>)}</select></label>
    </form>
    {loading && <p role="status">Loading attendance history…</p>}
    {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
    {data && <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(105px, 1fr))", gap: 8 }}>
        {([['Present', data.summary.present], ['Late', data.summary.late], ['Absent', data.summary.absent], ['Leave', data.summary.leave], ['Unmarked', data.summary.unmarked], ['Attendance', data.summary.attendanceRate === null ? "—" : `${data.summary.attendanceRate}%`]] as const).map(([title, value]) => <div className="panel" key={title} style={{ padding: 10 }}><small>{title}</small><div style={{ fontSize: 23, fontWeight: 700 }}>{value}</div></div>)}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>Daily register: {data.summary.recorded} recorded days in {data.summary.calendarDays} calendar days. Attendance = (Present + Late) ÷ recorded days. Unmarked includes non-working days and is never counted as absent.</p>
      <h3 style={{ fontSize: 16 }}>Daily Attendance · {data.from} to {data.to}</h3>
      <div className="admin-table-wrap" style={{ maxHeight: 330, overflow: "auto" }}><table><thead><tr><th>Date</th><th>Status</th><th>Remarks</th><th>Recorded By</th><th>Last Updated (IST)</th></tr></thead><tbody>
        {data.days.filter(day => status === "all" || day.status === status).map(day => <tr key={day.date}><td>{day.date}</td><td><span className={`chip ${day.status === "Present" ? "ok" : day.status === "Absent" ? "bad" : day.status === "Unmarked" ? "" : "warn"}`}>{day.status}</span></td><td>{day.remarks || "—"}</td><td>{day.recordedBy || "—"}</td><td>{time(day.updatedAt)}</td></tr>)}
        {!data.days.some(day => status === "all" || day.status === status) && <tr><td colSpan={5}>No attendance matches this status.</td></tr>}
      </tbody></table></div>
      {(personType === "student" || personType === "driver") && <>
        <h3 style={{ fontSize: 16 }}>{personType === "student" ? "Bus Boarding & Drop History" : "Driver Trip History"}</h3>
        <p className="muted" style={{ fontSize: 12 }}>Trip activity is separate from the daily attendance register.</p>
        <div className="admin-table-wrap" style={{ maxHeight: 260, overflow: "auto" }}><table><thead><tr><th>Date / Shift</th><th>Route / Vehicle</th><th>Status</th><th>{personType === "student" ? "Boarding (IST)" : "Start (IST)"}</th><th>{personType === "student" ? "Drop (IST)" : "End (IST)"}</th></tr></thead><tbody>
          {data.trips.map(trip => <tr key={trip.id}><td>{trip.date} · {trip.shift}</td><td>{trip.routeName}<div className="muted">{trip.vehicle}</div></td><td>{trip.status}</td><td>{time(trip.startAt)}{trip.pickup && <div>{trip.pickup}</div>}</td><td>{time(trip.endAt)}{trip.drop && <div>{trip.drop}</div>}</td></tr>)}
          {!data.trips.length && <tr><td colSpan={5}>No trip activity recorded in this date range.</td></tr>}
        </tbody></table></div>
      </>}
    </>}
  </dialog>;
}

export function AttendancePersonButton({ personType, personId, label }: { personType: AttendancePersonType; personId: string; label: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)} title="View attendance details" style={{ border: 0, background: "none", color: "#354f94", font: "inherit", fontWeight: 700, padding: 0, textAlign: "left", textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer" }}>{label}</button>{open && <AttendanceDetailsModal personType={personType} personId={personId} label={label} onClose={() => setOpen(false)} />}</>;
}
