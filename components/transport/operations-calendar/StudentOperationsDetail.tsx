"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { HistoricalPeriod } from "@/lib/transport/operations-history";
import { calendarApi, calendarRequest } from "./request";
import styles from "./calendar.module.css";

type StudentDetail = {
  student: {
    id: string; name: string; code: string; class: string; section?: string; currentRoute?: string; currentPickup?: string;
    currentDrop?: string; active: boolean; archived: boolean; rfidStatus: string; consentRecorded: boolean; parentName?: string;
    parentPhone?: string; address?: string; email?: string; admissionDate?: string; gender?: string;
  };
  firstTrackedDate?: string;
  selected: { status: string; routeName: string; pickup: string; drop: string; observed: boolean }[];
  attendance?: { status: string; remarks?: string };
  serviceEvents: { date: string; kind: string; route?: string }[];
  periods: HistoricalPeriod[];
};

export function StudentOperationsDetail({ id, date, routes, onClose, onChanged }: {
  id: string; date: string; routes: { id: string; name: string }[]; onClose: () => void; onChanged: () => void;
}) {
  const [data, setData] = useState<StudentDetail>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [routeId, setRouteId] = useState("");
  const endpoint = `${calendarApi}/students/${encodeURIComponent(id)}`;

  useEffect(() => {
    const controller = new AbortController();
    calendarRequest<StudentDetail>(`${endpoint}?date=${date}`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load the student."); });
    return () => controller.abort();
  }, [endpoint, date, revision]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onClose]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await calendarRequest(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ start, end: end || null, routeId: routeId || null }),
      });
      setStart(""); setEnd(""); setRouteId("");
      setRevision(value => value + 1);
      setNotice("Historical period saved.");
      onChanged();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save the period."); }
    finally { setSaving(false); }
  }

  const student = data?.student;
  const fields = student ? [
    ["Student ID", student.code], ["Class", student.class], ["Section", student.section],
    ["Current transport", student.archived ? "Archived student" : student.active ? "Active" : "Not Using Transport"],
    ["Current route", student.currentRoute], ["Current pickup", student.currentPickup], ["Current drop", student.currentDrop],
    ["RFID status", student.rfidStatus], ["Consent recorded", student.consentRecorded ? "Yes" : "No"],
    ...("parentName" in student ? [
      ["Parent or guardian", student.parentName], ["Parent phone", student.parentPhone], ["Address", student.address],
      ["Student email", student.email], ["Admission date", student.admissionDate], ["Gender", student.gender],
    ] : []),
  ] : [];
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Student details" onClick={event => event.stopPropagation()}
        style={{ maxWidth: 780, maxHeight: "85vh", overflowY: "auto" }}>
        <div className="row between">
          <h2>{student?.name ?? "Student Details"}</h2>
          <button type="button" className="btn sm" onClick={onClose} autoFocus>Close</button>
        </div>
        {!data && !error && <p role="status">Loading student details…</p>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {student && data && <>
          <dl className={styles.details}>
            {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
          </dl>
          <h3>Transport on {date}</h3>
          {data.selected.length ? data.selected.map((item, index) => <p key={index}>
            <strong>{item.status}</strong> · {item.routeName}{item.observed ? " · Recorded ride" : ""}
            {item.pickup ? ` · Pickup ${item.pickup}` : ""}{item.drop ? ` · Drop ${item.drop}` : ""}
          </p>) : <p className="muted">No transport status is recorded for this date.</p>}
          <p>Attendance {data.attendance?.status ?? "Unmarked"}{data.attendance?.remarks ? ` · ${data.attendance.remarks}` : ""}</p>
          {data.serviceEvents.length > 0 && <>
            <h3>Joining and Leaving History</h3>
            <ul>{data.serviceEvents.map((event, index) => <li key={index}>{event.date} · {event.kind}{event.route ? ` · ${event.route}` : ""}</li>)}</ul>
          </>}
          {data.firstTrackedDate && <>
            <h3>Record Historical Transport Period</h3>
            <p className="muted">Enter confirmed dates before {data.firstTrackedDate}. The end date is the first day after the period. An active period ends on the leaving date.</p>
            {data.periods.length > 0 && <ul>{data.periods.map(period => <li key={period.start}>
              {period.start} to {period.end ?? "first tracked assignment"} · {routes.find(route => route.id === period.routeId)?.name ?? "Not Using Transport"}
            </li>)}</ul>}
            <form onSubmit={save}>
              <div className={styles.controls}>
                <label>Historical route<select aria-label="Historical route" value={routeId} onChange={event => setRouteId(event.target.value)}>
                  <option value="">Not Using Transport</option>
                  {routes.map(route => <option value={route.id} key={route.id}>{route.name}</option>)}
                </select></label>
                <label>{routeId ? "Joining Date" : "Start Date"}<input type="date" required value={start} max={data.firstTrackedDate} onChange={event => setStart(event.target.value)} /></label>
                <label>{routeId ? "Leaving Date" : "End Date"}<input type="date" value={end} max={data.firstTrackedDate} onChange={event => setEnd(event.target.value)} /></label>
              </div>
              <button className="btn pri" disabled={saving}>{saving ? "Saving…" : "Save Historical Period"}</button>
              {notice && <p role="status">{notice}</p>}
            </form>
          </>}
        </>}
      </div>
    </div>
  );
}
