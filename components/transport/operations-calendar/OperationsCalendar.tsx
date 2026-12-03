"use client";

import { useEffect, useState } from "react";
import { addDaysIST } from "@/lib/db/constants";
import type { OperationsDay } from "@/lib/transport/operations-calendar";
import { monthStart, weekdays, type CalendarView } from "@/lib/transport/operations-dates";
import { isOperationsDate } from "@/lib/transport/operations-history";
import { StudentOperationsDetail } from "./StudentOperationsDetail";
import { calendarApi, calendarRequest } from "./request";
import styles from "./calendar.module.css";

const categories = [
  { label: "Joined", key: "joined", style: styles.joined },
  { label: "Left", key: "left", style: styles.left },
  { label: "Active", key: "active", style: styles.active },
  { label: "Not Using Transport", key: "notUsing", style: styles.unused },
] as const;
type Category = typeof categories[number]["label"];
type Option = { id: string; name: string };
type CalendarData = {
  today: string;
  trackingSince?: string;
  selected: OperationsDay;
  routes: Option[];
  vehicles: Option[];
  students: (Option & { code: string })[];
  days: { date: string; unknown: number; partialHistory: boolean; joined: number; left: number; active: number; notUsing: number; events: string[] }[];
};

function displayDate(date: string, options: Intl.DateTimeFormatOptions = { dateStyle: "full" }) {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
}

function displayTime(time: string) {
  if (!time.includes("T")) return time || "—";
  return new Date(time).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
}

export function OperationsCalendar({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [view, setView] = useState<CalendarView>("Month");
  const [routeId, setRouteId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [category, setCategory] = useState<Category | "All">("All");
  const [data, setData] = useState<CalendarData>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [studentId, setStudentId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ date, view, routeId, vehicleId });
    setLoading(true);
    setError("");
    calendarRequest<CalendarData>(`${calendarApi}?${query}`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load transport operations.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [date, view, routeId, vehicleId, refresh]);

  function move(delta: number) {
    const next = view === "Month" ? monthStart(date.slice(0, 7), delta) : addDaysIST(date, (view === "Week" ? 7 : 1) * delta);
    if (isOperationsDate(next)) setDate(next);
  }

  const selected = !loading && !error && data?.selected.date === date ? data.selected : undefined;
  const dateHeading = view === "Month" ? displayDate(date, { month: "long", year: "numeric" }) : displayDate(date);
  return (
    <div className="stack" style={{ gap: 16 }}>
      <header className="portal-highlight row between">
        <h1>Transport Operations Calendar</h1>
        <button className="btn" type="button" onClick={() => setDate(data?.today ?? initialDate)}>Today</button>
      </header>
      <section className="panel" aria-label="Calendar controls">
        <div className={styles.controls}>
          <label>Select date
            <input type="date" min="0001-01-07" max="9998-12-31" aria-label="Select date" value={date}
              onChange={event => { if (isOperationsDate(event.target.value)) setDate(event.target.value); }} />
          </label>
          <label>Route
            <select aria-label="Filter by route" value={routeId} onChange={event => setRouteId(event.target.value)}>
              <option value="">All Routes</option>
              {data?.routes.map(route => <option value={route.id} key={route.id}>{route.name}</option>)}
            </select>
          </label>
          <label>Vehicle
            <select aria-label="Filter by vehicle" value={vehicleId} onChange={event => setVehicleId(event.target.value)}>
              <option value="">All Vehicles</option>
              {data?.vehicles.map(vehicle => <option value={vehicle.id} key={vehicle.id}>{vehicle.name}</option>)}
            </select>
          </label>
          <label>Student details
            <select aria-label="Open student details" value="" onChange={event => setStudentId(event.target.value)}>
              <option value="">Select a student</option>
              {data?.students.map(student => <option value={student.id} key={student.id}>{student.name} · {student.code}</option>)}
            </select>
          </label>
        </div>
        <div className={`row between ${styles.toolbar}`}>
          <div className={`row ${styles.toolbar}`}>
            <button className="btn sm" type="button" onClick={() => move(-1)}>Previous {view}</button>
            <strong>{dateHeading}</strong>
            <button className="btn sm" type="button" onClick={() => move(1)}>Next {view}</button>
          </div>
          <div className={`row ${styles.toolbar}`} aria-label="Calendar view">
            {(["Day", "Week", "Month"] as const).map(option => <button key={option} type="button"
              className={`btn sm ${view === option ? "pri" : ""}`} aria-pressed={view === option} onClick={() => setView(option)}>{option}</button>)}
          </div>
        </div>
        {error && <p role="alert" className={styles.error}>{error} <button className="btn sm" onClick={() => setRefresh(value => value + 1)}>Retry</button></p>}
        {loading && <p role="status">Loading operations…</p>}
        {view !== "Day" && !loading && !error && data && (
          <div className={styles.calendarScroll} style={{ marginTop: 14 }}>
            <div className={`cal ${styles.days}`}>
              {weekdays.map(day => <div className="cal-h" key={day}>{day}</div>)}
              {data.days.map(day => (
                <button type="button" key={day.date}
                  className={`${styles.cell} ${view === "Month" && day.date.slice(0, 7) !== date.slice(0, 7) ? styles.outside : ""}`}
                  aria-label={displayDate(day.date)} aria-pressed={day.date === date} onClick={() => setDate(day.date)}>
                  <strong>{Number(day.date.slice(8))}</strong>
                  {categories.map(item => day[item.key] > 0 && <span className={`${styles.badge} ${item.style}`} key={item.key}>
                    {day[item.key]} {item.key === "notUsing" ? "Not Using" : item.label}
                  </span>)}
                  {day.partialHistory && <small className="muted">{day.date > data.today ? "Upcoming" : "Partial history"}</small>}
                  {day.events.length > 0 && <small>{day.events.join(", ")}</small>}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      {selected && (
        <>
          <section className="panel">
            <div className={`row between ${styles.toolbar}`}>
              <h2>{displayDate(selected.date)}</h2>
              {view !== "Day" && <div className={`row ${styles.toolbar}`}>
                <button type="button" className="btn sm" onClick={() => setDate(addDaysIST(date, -1))}>Previous Day</button>
                <button type="button" className="btn sm" onClick={() => setDate(addDaysIST(date, 1))}>Next Day</button>
              </div>}
            </div>
            {selected.date > (data?.today ?? initialDate) ? <p className="muted">Upcoming day. Recorded events and planned assignments appear below as available.</p>
              : selected.partialHistory && <p className="muted">Partial enrollment history. Tracking began {data?.trackingSince ?? "on a later date"}.{selected.unknown > 0 && ` Transport status is unknown for ${selected.unknown} students.`}</p>}
            <div className={`row ${styles.toolbar}`} aria-label="Student transport categories">
              <button type="button" className="btn sm" aria-pressed={category === "All"} onClick={() => setCategory("All")}>All categories</button>
              {categories.map(item => <button key={item.label} type="button" className={`btn sm ${item.style}`}
                aria-pressed={category === item.label} onClick={() => setCategory(item.label)}>{item.label} · {selected.rows[item.label].length}</button>)}
            </div>
            {categories.filter(item => category === "All" || category === item.label).map(item => (
              <section key={item.label} style={{ marginTop: 14 }}>
                <h3><span className={`${styles.badge} ${item.style}`}>{item.label} · {selected.rows[item.label].length}</span></h3>
                {selected.rows[item.label].length ? <div className="admin-table-wrap">
                  <table>
                    <thead><tr><th>Student</th><th>Student ID</th><th>Class</th><th>Route</th><th>Pickup</th><th>Drop</th></tr></thead>
                    <tbody>{[...selected.rows[item.label]].sort((a, b) => a.routeName.localeCompare(b.routeName) || a.name.localeCompare(b.name)).map((student, index) => (
                      <tr key={`${student.id}:${index}`}>
                        <td><button className={styles.studentButton} type="button" onClick={() => setStudentId(student.id)}>{student.name}</button></td>
                        <td>{student.studentCode}</td><td>{student.cls || "—"}</td>
                        <td>{student.routeName}{student.observed && <small className="muted"> · Recorded ride</small>}</td>
                        <td>{student.pickup || "—"}</td><td>{student.drop || "—"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div> : <p className="muted">No records for this selection.</p>}
              </section>
            ))}
          </section>
          <section className="panel">
            <h2>Vehicle and Driver Assignments</h2>
            {selected.assignments.length ? <div className="admin-table-wrap"><table>
              <thead><tr><th>Route</th><th>Shift</th><th>Vehicle</th><th>Driver</th><th>Source</th><th>Status</th><th>Departure</th><th>Arrival</th><th>Boarded</th><th>Absent</th><th>Notes</th></tr></thead>
              <tbody>{selected.assignments.map(item => <tr key={`${item.source}:${item.id}`}>
                <td>{item.routeName}</td><td>{item.shift || "—"}</td><td>{item.vehicleRegNo ?? item.vehicleId ?? "—"}</td>
                <td>{item.driverName ?? item.driverId ?? "—"}</td><td>{item.source}</td><td>{item.status}</td>
                <td>{displayTime(item.departure)}</td><td>{displayTime(item.arrival)}</td>
                <td>{item.source === "Trip" ? item.boarded : "—"}</td><td>{item.source === "Trip" ? item.absent : "—"}</td><td>{item.notes || "—"}</td>
              </tr>)}</tbody>
            </table></div> : <p className="muted">No assignments were recorded for this selection.</p>}
          </section>
          <section className="panel">
            <h2>Daily Transport Operations</h2>
            <p>Pre-trip checks recorded {selected.checks.recorded} · Checks with failures {selected.checks.failed}</p>
            {selected.events.map(event => <p key={event.id}><strong>{event.title}</strong> · {event.type}{event.noTransport ? " · No transport" : ""}{event.time ? ` · ${event.time}` : ""}</p>)}
            <div className="admin-table-wrap"><table>
              <thead><tr><th>Recorded attendance</th><th>Present</th><th>Absent</th><th>Late</th><th>Leave</th></tr></thead>
              <tbody>{Object.entries(selected.attendance).map(([type, attendance]) => <tr key={type}><th>{type === "students" ? "Students" : "Drivers"}</th>
                {Object.entries(attendance).map(([status, count]) => <td key={status}>{count}</td>)}</tr>)}</tbody>
            </table></div>
            {selected.reports.length > 0 && <div className="admin-table-wrap"><table>
              <caption>Saved daily reports</caption>
              <thead><tr><th>Route</th><th>Students</th><th>Present</th><th>Absent</th><th>Remarks</th></tr></thead>
              <tbody>{selected.reports.map(report => <tr key={report.routeId}><td>{report.routeName}</td><td>{report.totalStudents}</td>
                <td>{report.presentStudents}</td><td>{report.absentStudents}</td><td>{report.remarks || "—"}</td></tr>)}</tbody>
            </table></div>}
          </section>
        </>
      )}
      {studentId && <StudentOperationsDetail key={studentId} id={studentId} date={date} routes={data?.routes ?? []}
        onClose={() => setStudentId("")} onChanged={() => setRefresh(value => value + 1)} />}
    </div>
  );
}
