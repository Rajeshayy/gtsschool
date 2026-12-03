"use client";
import { useCallback, useEffect, useState } from "react";
import type { CalendarEventRecord } from "@/lib/db/types";

export default function SchoolCalendarPage() {
  const [events, setEvents] = useState<CalendarEventRecord[]>([]);
  const [today, setToday] = useState("");
  const [month, setMonth] = useState("2026-11");
  const [modalOpen, setModalOpen] = useState(false);

  const [date, setDate] = useState("");
  const [type, setType] = useState<CalendarEventRecord["type"]>("Holiday");
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [noTransport, setNoTransport] = useState(true);
  const [notify, setNotify] = useState(true);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    setEvents(json.calendar || []);
    setToday(json.today || "");
    if (json.today) {
      setDate((prev) => prev || json.today);
      setMonth((prev) => (prev === "2026-11" ? json.today.slice(0, 7) : prev));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveEvent(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, type, title, time, noTransport, notify }),
    });
    if (res.ok) {
      setModalOpen(false);
      setTitle("");
      await load();
    }
  }

  async function removeEvent(id: string) {
    const res = await fetch(`/api/calendar?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) await load();
  }

  const [yr, mo] = month.split("-").map(Number);
  const firstDay = new Date(Date.UTC(yr, mo - 1, 1));
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const lead = (firstDay.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(yr, mo - 1 + delta, 1));
    setMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`);
  };

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>School calendar</h1>
          <p className="sub">Holidays, early dismissals, late starts &amp; events · trips adjust automatically and parents receive auto notices</p>
        </div>
        <button type="button" className="btn pri" onClick={() => setModalOpen(true)}>+ Add to calendar</button>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.6fr) minmax(260px,1fr)", alignItems: "start" }}>
        <section className="panel">
          <div className="row between" style={{ marginBottom: 10 }}>
            <button type="button" className="btn sm" onClick={() => shiftMonth(-1)}>‹</button>
            <h2>{month}</h2>
            <button type="button" className="btn sm" onClick={() => shiftMonth(1)}>›</button>
          </div>
          <div className="cal">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="cal-h">{d}</div>
            ))}
            {cells.map((d, idx) => {
              if (!d) return <div key={`e-${idx}`} className="cal-d empty" />;
              const dayEvents = events.filter((ev) => ev.date === d);
              return (
                <div
                  key={d}
                  className={`cal-d ${d === today ? "today" : ""}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    setDate(d);
                    setModalOpen(true);
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{Number(d.slice(8))}</span>
                  {dayEvents.map((ev) => (
                    <span
                      key={ev.id}
                      className={`cal-e ${ev.noTransport ? "bad" : ev.type === "Early dismissal" || ev.type === "Late start" ? "warn" : "live"}`}
                    >
                      {ev.time ? `${ev.time} ` : ""}{ev.title}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <h2 style={{ marginBottom: 10 }}>Coming up</h2>
          {events.length === 0 ? (
            <p className="muted">Nothing scheduled.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {[...events].sort((a, b) => a.date.localeCompare(b.date)).map((ev) => (
                <div key={ev.id} className="row between" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                  <div>
                    <b>{ev.date}</b> · {ev.title}
                    {ev.time && <span className="muted"> · {ev.time}</span>}
                    <div>
                      <span className={`chip ${ev.noTransport ? "bad" : "live"}`}>
                        {ev.noTransport ? "No transport" : ev.type}
                      </span>
                    </div>
                  </div>
                  <button type="button" className="btn sm danger" onClick={() => removeEvent(ev.id)}>Delete</button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {modalOpen && (
        <div className="modal-bg" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Add to school calendar</h2>
            <form onSubmit={saveEvent} style={{ display: "grid", gap: 12 }}>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              <select
                value={type}
                onChange={(e) => {
                  const val = e.target.value as CalendarEventRecord["type"];
                  setType(val);
                  setNoTransport(val === "Holiday");
                }}
              >
                <option value="Holiday">Holiday</option>
                <option value="Early dismissal">Early dismissal</option>
                <option value="Late start">Late start</option>
                <option value="Exam">Exam</option>
                <option value="Event">Event</option>
              </select>
              <input type="text" placeholder="Title (e.g. Annual Sports Day)" value={title} onChange={(e) => setTitle(e.target.value)} required />
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              <label className="row" style={{ fontSize: 13.5 }}>
                <input type="checkbox" checked={noTransport} onChange={(e) => setNoTransport(e.target.checked)} />
                No transport on this day (blocks trips)
              </label>
              <label className="row" style={{ fontSize: 13.5 }}>
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
                Notify parents automatically (day before + on the day)
              </label>
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Save calendar event</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
