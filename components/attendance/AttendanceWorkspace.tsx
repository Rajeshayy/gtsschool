"use client";

import { useEffect, useState, type FormEvent } from "react";
import { attendanceKinds, countAttendance, offsetDate, personDays, statuses, type AttendancePerson, type AttendanceRow, type AttendanceStatus } from "@/lib/attendance/model";
import styles from "./attendance.module.css";

const endpoint = "/api/attendance/management";
const labels: Record<string, string> = { driver: "Drivers", student: "Students", teacher: "Teachers" };
type Result = { routes: { id: string; name: string; bus: string }[]; roster: AttendancePerson[]; people: AttendancePerson[]; rows: AttendanceRow[] };
type Draft = { personIds: string[]; date: string; status: AttendanceStatus; checkIn: string; checkOut: string; remarks: string; editing?: boolean };

async function request(url: string, options?: RequestInit) {
  const response = await fetch(url, { ...options, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "The request failed.");
  return body;
}

function ActivityList({ title, rows }: { title: string; rows: AttendanceRow[] }) {
  return <section className={styles.panel}><h2>{title}</h2>
    {rows.length ? <ul className={styles.activity}>{rows.slice(0, 8).map(row =>
      <li key={row.id}><span>{row.person.name}<small>{labels[row.person.kind]} · {row.date}</small></span>
        <span className={styles.pill} data-status={row.status}>{row.status}</span></li>)}</ul> : <p className={styles.muted}>No records.</p>}
    {rows.length > 8 && <small>Showing 8 of {rows.length}</small>}
  </section>;
}

export function AttendanceWorkspace({ view, transport, today }: { view: string; transport: boolean; today: string }) {
  const dashboard = view === "dashboard";
  const reports = view === "reports";
  const teachers = view === "teachers";
  const [date, setDate] = useState(today);
  const [period, setPeriod] = useState("day");
  const [kind, setKind] = useState(dashboard || reports ? "all" : teachers ? "teacher" : view);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [personId, setPersonId] = useState("");


  const [result, setResult] = useState<Result>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [teacherForm, setTeacherForm] = useState<AttendancePerson | true | undefined>();
  const [remove, setRemove] = useState<AttendanceRow>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [limit, setLimit] = useState(50);
  const month = date.slice(0, 7) + "-01";
  const week = offsetDate(date, -6);
  const endOfMonth = offsetDate(date.slice(0, 7) + "-28", 4).slice(0, 7) + "-01";
  const monthEnd = offsetDate(endOfMonth, -1);
  const from = dashboard ? date : period === "month" ? month : period === "week" ? week : date;
  const to = !dashboard && period === "month" && monthEnd < today ? monthEnd : dashboard || period !== "month" ? date : today;
  const params = new URLSearchParams({ kind, from, to });
  if (search.trim()) params.set("q", search.trim());
  if (personId) params.set("personId", personId);
  Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await request(endpoint + "?" + query, { signal: controller.signal });
        if (!controller.signal.aborted) { setResult(data); setLimit(50); }
      } catch (error) {
        if (!controller.signal.aborted) { setError((error as Error).message); setResult(undefined); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    const timer = window.setTimeout(load, 150);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, revision]);

  const rows = result?.rows ?? [];
  const roster = result?.roster ?? [];
  const trendRows = dashboard ? personDays(rows) : rows;
  const daily = trendRows.filter(row => row.date === date);
  const summary = countAttendance(dashboard ? daily : rows);
  const transportStudent = view === "student";
  const title = dashboard ? "Transport Attendance Dashboard" : reports ? "Transport Attendance Reports" :
    ({ driver: "Driver Attendance", student: "Student Transport Attendance", teacher: "Teacher Transport Attendance", teachers: "Transport Teachers" })[view];
  const editable = view === "teacher" || view === "driver";
  const routeOptions = result?.routes ?? [];
  const routeFilter = filters.routeId;
  const enrolled = (result?.people ?? []).filter(person => person.active);
  const boarded = (row: AttendanceRow) => row.person.kind !== "driver" &&
    (row.status === "Present" || row.status === "Late" || row.status === "Half Day");
  const boarderIds = new Set(daily.filter(boarded).map(row => row.person.kind + ":" + row.personId));
  const groupSummary = (key: "bus" | "route") => {
    const names = [...new Set([...enrolled.map(person => person[key]), ...daily.map(row => row.person[key])].filter(Boolean))];
    return <section className={styles.panel}><h2>{key === "bus" ? "Bus attendance" : "Route attendance"}</h2>
      {names.length ? <div className={styles.tableWrap}><table><thead><tr>
        <th>{key === "bus" ? "Bus" : "Route"}</th><th>Students boarded</th><th>Teachers boarded</th><th>Drivers present</th><th>Drivers absent</th>
      </tr></thead><tbody>{names.map(name => {
        const group = daily.filter(row => row.person[key] === name);
        return <tr key={name}><th scope="row">{name}</th>
          <td>{group.filter(row => row.person.kind === "student" && boarded(row)).length}</td>
          <td>{group.filter(row => row.person.kind === "teacher" && boarded(row)).length}</td>
          <td>{group.filter(row => row.person.kind === "driver" && row.status === "Present").length}</td>
          <td>{group.filter(row => row.person.kind === "driver" && row.status === "Absent").length}</td></tr>;
      })}</tbody></table></div> : <p>No assigned buses or routes match these filters.</p>}
    </section>;
  };

  function startMark(ids: string[]) {
    setError("");
    const previous = ids.length === 1 ? rows.find(row => row.personId === ids[0] && row.date === date) : undefined;
    setDraft({ personIds: ids, date, status: previous?.status ?? "Present", checkIn: previous?.checkIn ?? "",
      checkOut: previous?.checkOut ?? "", remarks: previous?.remarks ?? "", editing: Boolean(previous) });
  }

  async function save(options: RequestInit, url: string, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(url, options);
      setDraft(undefined);
      setRemove(undefined);
      setTeacherForm(undefined);

      setMessage(success);
      setRevision(value => value + 1);
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = draft ? { ...draft, kind: view } : { ...Object.fromEntries(new FormData(event.currentTarget)), action: teacherForm === true ? "addTeacher" : "assignTeacher" };
    void save({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
      endpoint, draft ? "Attendance saved." : "Teacher transport assignment saved.");
  }

  const showClass = (view === "student" || reports && (kind === "all" || kind === "student"));
  const showPickup = transportStudent || reports && (kind === "all" || kind === "student");
  const showBus = true;
  const optionsFor = (key: "cls" | "section" | "department" | "bus") =>
    [...new Set([...roster, ...rows.map(row => row.person)].map(person => person[key]).filter((value): value is string => Boolean(value)))].sort();
  const filter = (key: "cls" | "section" | "department" | "bus", label: string) =>
    <label>{label}<select value={filters[key] ?? ""} onChange={event => setFilters({ ...filters, [key]: event.target.value })}>
      <option value="">All</option>{optionsFor(key).map(item => <option key={item}>{item}</option>)}
    </select></label>;

  return <div className={styles.workspace}>
    <header className={styles.between}>
      <div><h1>{title}</h1><p className={styles.muted}>{transportStudent ? "Bus boarding and drop-off from recorded trips." :
        dashboard ? "Daily attendance, trends and recent records." : reports ? "Review attendance across the selected period." : "Daily records, individual history and attendance summaries."}</p></div>
      <div className={styles.actions}>
        {editable && <button type="button" className={styles.primary} onClick={() => startMark([])}>Mark attendance</button>}
        {teachers && <button type="button" onClick={() => { setError(""); setTeacherForm(true); }}>Add teacher</button>}
        {!dashboard && !teachers && !loading && result && (
          <><a href={endpoint + "?" + query + "&format=xlsx"}>Export Excel</a><a href={endpoint + "?" + query + "&format=pdf"}>Export PDF</a></>)}
      </div>
    </header>

    {message && <p className={styles.success} role="status">{message}</p>}
    {error && !draft && !teacherForm && !remove && <p className={styles.error} role="alert">{error} <button onClick={() => setRevision(value => value + 1)}>Retry</button></p>}
    <section className={styles.panel} aria-label="Attendance filters">
      <div className={styles.filters}>
        <label>{period === "month" ? "Month" : dashboard || period === "day" ? "Date" : "Week ending"}
          <input type={period === "month" ? "month" : "date"} value={period === "month" ? date.slice(0, 7) : date}
            max={period === "month" ? today.slice(0, 7) : today} onChange={event => {
              if (event.target.value) setDate(period === "month" ? event.target.value + "-01" : event.target.value);
            }} /></label>
        {!dashboard && !teachers && <>
          <label>Period<select value={period} onChange={event => setPeriod(event.target.value)}>
            <option value="day">Daily</option>{!transport && <option value="week">Weekly</option>}<option value="month">Monthly</option>
          </select></label>
          {reports && <label>Module<select value={kind} onChange={event => { setKind(event.target.value); setFilters({}); }}>
            <option value="all">All modules</option>
            {attendanceKinds.map(value => <option value={value} key={value}>{labels[value]}</option>)}
          </select></label>}
          <label>Search<input type="search" placeholder="Name or ID" value={search} onChange={event => setSearch(event.target.value)} /></label>
          {!reports && <label>Individual history<select value={personId} onChange={event => setPersonId(event.target.value)}>
            <option value="">Everyone</option>{roster.map(person => <option value={person.id} key={person.id}>{person.name} · {person.code}</option>)}
          </select></label>}
          {showClass && filter("cls", "Class")}{showClass && filter("section", "Section")}

          <label>Status<select value={filters.status ?? ""} onChange={event => setFilters({ ...filters, status: event.target.value })}>
            <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
          </select></label>
        </>}
        <label>Route<select value={routeFilter ?? ""} onChange={event => setFilters({ ...filters, routeId: event.target.value })}>
          <option value="">All routes</option>{routeOptions.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}
        </select></label>
        {filter("bus", "Bus")}
      </div>
    </section>

    {loading && <p role="status" className={styles.muted}>Loading attendance…</p>}
    {!loading && result && <>
      {dashboard ? <>
        <div className={styles.grid}>
          {attendanceKinds.map(value => {
            const counts = countAttendance(daily.filter(row => row.person.kind === value));
            const group = enrolled.filter(person => person.kind === value);
            const boardedCount = group.filter(person => boarderIds.has(person.kind + ":" + person.id)).length;
            return <section className={styles.panel} key={value}><h2>{value === "driver" ? "Drivers" : "Transport " + labels[value]}</h2>
              <dl className={styles.stats}><div><dt>Total</dt><dd>{group.length}</dd></div>
                <div><dt>{value === "driver" ? "Present" : "Boarded"}</dt><dd>{value === "driver" ? counts.Present : boardedCount}</dd></div>
                <div><dt>{value === "driver" ? "Absent" : "Not boarded"}</dt><dd>{value === "driver" ? counts.Absent : group.length - boardedCount}</dd></div></dl></section>;
          })}
        </div>
        <p className={styles.muted}>Not boarded includes passengers without a recorded boarding for the selected date.</p>
        {groupSummary("bus")}
        {groupSummary("route")}
        <div className={styles.grid}>
          <ActivityList title="Recent attendance" rows={[...rows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))} />
          <ActivityList title="Absent" rows={daily.filter(row => row.status === "Absent")} />
          <ActivityList title="Late arrivals" rows={daily.filter(row => row.status === "Late")} />
        </div>
      </> : teachers ? <section className={styles.panel}><h2>Registered transport teachers</h2>
        {enrolled.length ? <div className={styles.tableWrap}><table><thead><tr><th>Name</th><th>Employee ID</th><th>Bus</th><th>Route</th><th>Actions</th></tr></thead>
          <tbody>{enrolled.map(person => <tr key={person.id}><th scope="row">{person.name}</th><td>{person.code}</td><td>{person.bus}</td><td>{person.route}</td>
            <td><button onClick={() => { setError(""); setTeacherForm(person); }}>Change route</button>
            <button disabled={busy} onClick={() => {
              if (!window.confirm(`End the transport assignment for ${person.name}?`)) return;
              void save({ method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "endTeacherTransport", teacherId: person.id }) }, endpoint, "Transport assignment ended.");
            }}>End transport</button></td></tr>)}</tbody></table></div> :
          <p>No transport teachers are registered for these filters.</p>}
      </section> : <>
        <div className={styles.grid}>
          {statuses.map(status => <section className={styles.panel} key={status}><span className={styles.pill} data-status={status}>{status}</span>
            <strong className={styles.rate}>{summary[status]}</strong></section>)}
        </div>
        <section className={styles.panel}>
          <div className={styles.between}><h2>{transportStudent ? "Trip attendance" : "Attendance records"}</h2><small>{rows.length} records · {from} to {to}</small></div>
          {!rows.length ? <p className={styles.empty}>No attendance records match these filters.</p> :
            <div className={styles.tableWrap} tabIndex={0} aria-label="Scrollable attendance records">
              <table><thead><tr>
                <th scope="col">Name</th><th scope="col">ID</th>{reports && <th scope="col">Module</th>}
                {showClass && <><th scope="col">Class</th><th scope="col">Section</th></>}
                {showPickup && <><th scope="col">Pickup Point</th><th scope="col">Drop-off Point</th></>}
                {showBus && <><th scope="col">Bus</th><th scope="col">Route</th></>}
                <th scope="col">Date</th>{transport && view !== "driver" && <th scope="col">Shift</th>}
                <th scope="col">{view === "student" || view === "teacher" ? "Boarding time" : "Check-in"}</th>
                <th scope="col">{view === "student" || view === "teacher" ? "Drop-off time" : "Check-out"}</th>
                <th scope="col">Status</th>{!transportStudent && <th scope="col">Remarks</th>}{editable && <th scope="col">Actions</th>}
              </tr></thead><tbody>{rows.slice(0, limit).map(row => <tr key={row.id}>
                <th scope="row">{row.person.name}</th><td>{row.person.code}</td>{reports && <td>{labels[row.person.kind]}</td>}
                {showClass && <><td>{row.person.cls || "—"}</td><td>{row.person.section || "—"}</td></>}
                {showPickup && <><td>{row.person.pickup || "—"}</td><td>{row.person.drop || "—"}</td></>}
                {showBus && <><td>{row.person.bus || "—"}</td><td>{row.person.route || "—"}</td></>}
                <td>{row.date}</td>{transport && view !== "driver" && <td>{row.shift || "—"}</td>}
                <td>{row.checkIn || "—"}</td><td>{row.checkOut || "—"}</td>
                <td><span className={styles.pill} data-status={row.status}>{row.status}</span></td>
                {!transportStudent && <td className={styles.remarks}>{row.remarks || "—"}</td>}
                {editable && <td><div className={styles.actions}><button onClick={() => {
                  setError("");
                  setDraft({ personIds: [row.personId], date: row.date, status: row.status, checkIn: row.checkIn,
                    checkOut: row.checkOut, remarks: row.remarks, editing: true });
                }}>Edit</button><button onClick={() => { setError(""); setRemove(row); }}>Delete</button></div></td>}
              </tr>)}</tbody></table>
            </div>}
          {rows.length > limit && <button onClick={() => setLimit(limit + 50)}>Show more records</button>}
        </section>
      </>}

    </>}

    {(draft || teacherForm || remove) && <dialog ref={element => { if (element && !element.open) element.showModal(); }}
      className={styles.dialog} aria-labelledby="attendance-dialog-title" onCancel={event => {
        event.preventDefault();
        if (!busy) { setDraft(undefined); setTeacherForm(undefined); setRemove(undefined); setError(""); }
      }}>
      <h2 id="attendance-dialog-title">{remove ? "Delete attendance?" : teacherForm ? "Save transport teacher" : draft?.editing ? "Edit attendance" : "Mark attendance"}</h2>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <form onSubmit={remove ? event => {
        event.preventDefault();
        void save({ method: "DELETE" }, endpoint + "?" + new URLSearchParams({ kind: view, id: remove.id }), "Attendance deleted.");
      } : submit}>
        {remove ? <p>Delete the record for {remove.person.name} on {remove.date}?</p> : draft ? <>
          {draft.editing || draft.personIds.length > 1 ? <p>{draft.personIds.length > 1 ? `${draft.personIds.length} students selected` :
            roster.find(person => person.id === draft.personIds[0])?.name}</p> :
            <label>Person<select required value={draft.personIds[0] ?? ""} onChange={event => setDraft({ ...draft, personIds: event.target.value ? [event.target.value] : [] })}>
              <option value="">Select a person</option>{roster.filter(person => person.active).map(person => <option key={person.id} value={person.id}>{person.name} · {person.code}</option>)}
            </select></label>}
          <label>Date<input type="date" required max={today} disabled={draft.editing} value={draft.date} onChange={event => setDraft({ ...draft, date: event.target.value })} /></label>
          <label>Status<select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as AttendanceStatus })}>
            {statuses.map(status => <option key={status}>{status}</option>)}</select></label>
          <div className={styles.filters}>
            <label>{view === "teacher" ? "Boarding time" : "Check-in"}<input type="time" value={draft.checkIn} onChange={event => setDraft({ ...draft, checkIn: event.target.value })} /></label>
            <label>{view === "teacher" ? "Drop-off time" : "Check-out"}<input type="time" value={draft.checkOut} onChange={event => setDraft({ ...draft, checkOut: event.target.value })} /></label>
          </div>
          <label>Remarks<textarea maxLength={500} value={draft.remarks} onChange={event => setDraft({ ...draft, remarks: event.target.value })} /></label>
          <p className={styles.muted}>Confirming replaces any attendance already saved for the selected people on this date.</p>
        </> : <>
          <label>Teacher name<input name="fullName" maxLength={100} required readOnly={teacherForm !== true}
            defaultValue={teacherForm && teacherForm !== true ? teacherForm.name : ""} /></label>
          <label>Employee ID<input name="teacherCode" maxLength={100} required readOnly={teacherForm !== true}
            defaultValue={teacherForm && teacherForm !== true ? teacherForm.code : ""} /></label>
          <label>Transport route<select name="routeId" required defaultValue={teacherForm && teacherForm !== true ? teacherForm.routeId : ""}>
            <option value="">Select a route</option>{routeOptions.filter(route => route.bus).map(route =>
              <option key={route.id} value={route.id}>{route.name} · {route.bus}</option>)}
          </select></label>
        </>}
        <div className={styles.actions}>
          <button type="button" autoFocus disabled={busy} onClick={() => { setDraft(undefined); setTeacherForm(undefined); setRemove(undefined); setError(""); }}>Cancel</button>
          <button type="submit" className={styles.primary} disabled={busy || Boolean(draft && !draft.personIds.length)}>
            {busy ? "Saving…" : remove ? "Confirm delete" : teacherForm ? "Save transport teacher" : "Confirm and save"}
          </button>
        </div>
      </form>
    </dialog>}
  </div>;
}
