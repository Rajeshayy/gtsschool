"use client";

import { BackButton } from "@/components/BackButton";
import { PortalLogo } from "@/components/PortalLogo";
import { PortalFooter } from "./PortalFooter";
import { useCallback, useEffect, useState } from "react";
import { COMPLAINT_CATEGORIES } from "@/lib/db/constants";
import type {
  CalendarEventRecord,
  ComplaintRecord,
  LeaveRecord,
  NoticeRecord,
  RouteRecord,
  StudentRecord,
  TelemetryRecord,
  TripRecord,
} from "@/lib/db/types";
import { AiCopilotDrawer } from "./AiCopilotDrawer";
import { RouteMapSvg } from "./RouteMapSvg";

type Lang = "en" | "te" | "hi";

const TR: Record<Lang, Record<string, string>> = {
  en: {},
  te: {
    "Track my child": "నా బిడ్డ బస్సు ట్రాకింగ్",
    "Ask GTS AI": "GTS AI ని అడగండి",
    "Morning pickup": "ఉదయం పికప్",
    "Afternoon drop": "మధ్యాహ్నం డ్రాప్",
    Morning: "ఉదయం",
    Afternoon: "మధ్యాహ్నం",
    "Bus started": "బస్సు బయలుదేరింది",
    "Not started yet": "ఇంకా బయలుదేరలేదు",
    "Boarded the bus": "బస్సు ఎక్కారు",
    "Waiting at": "వేచి ఉన్నారు",
    "Reached school": "పాఠశాలకు చేరారు",
    "Boarded at school": "పాఠశాలలో బస్సు ఎక్కారు",
    "Handed over at stop": "స్టాప్ వద్ద అప్పగించారు",
    "Absent / I will pick up": "గైర్హాజరు / నేనే తీసుకెళ్తాను",
    "Raise a complaint": "ఫిర్యాదు చేయండి",
    "Set home pickup location": "ఇంటి లొకేషన్ సెట్ చేయండి",
    "Home location saved": "ఇంటి లొకేషన్ సేవ్ అయింది",
    "My complaints": "నా ఫిర్యాదులు",
    "Notice from GTS": "GTS నుండి సూచన",
    "School calendar": "పాఠశాల క్యాలెండర్",
    Driver: "డ్రైవర్",
    Attendant: "అటెండెంట్",
    Stop: "స్టాప్",
    Route: "రూట్",
    "Drop OTP · share only with the attendant when you receive your child":
      "డ్రాప్ OTP · మీ బిడ్డను అందుకున్నప్పుడు మాత్రమే అటెండెంట్‌కు చెప్పండి",
  },
  hi: {
    "Track my child": "अपने बच्चे की बस ट्रैक करें",
    "Ask GTS AI": "GTS AI से पूछें",
    "Morning pickup": "सुबह पिकअप",
    "Afternoon drop": "दोपहर ड्रॉप",
    Morning: "सुबह",
    Afternoon: "दोपहर",
    "Bus started": "बस चल पड़ी",
    "Not started yet": "अभी शुरू नहीं हुई",
    "Boarded the bus": "बस में चढ़ गए",
    "Waiting at": "इंतज़ार",
    "Reached school": "स्कूल पहुँच गए",
    "Boarded at school": "स्कूल में बस में चढ़े",
    "Handed over at stop": "स्टॉप पर सौंपा गया",
    "Absent / I will pick up": "अनुपस्थित / मैं ले जाऊँगा",
    "Raise a complaint": "शिकायत करें",
    "Set home pickup location": "घर की लोकेशन सेव करें",
    "Home location saved": "घर की लोकेशन सेव हो गई",
    "My complaints": "मेरी शिकायतें",
    "Notice from GTS": "GTS की सूचना",
    "School calendar": "स्कूल कैलेंडर",
    Driver: "ड्राइवर",
    Attendant: "अटेंडेंट",
    Stop: "स्टॉप",
    Route: "रूट",
    "Drop OTP · share only with the attendant when you receive your child":
      "ड्रॉप OTP · बच्चे को लेते समय ही अटेंडेंट को बताएं",
  },
};

interface ParentPortalData {
  user: { id: string; fullName: string; email: string; phone: string | null };
  today: string;
  school: { id: string; name: string; area: string; startTime: string; endTime: string; contactPhone: string };
  students: StudentRecord[];
  routes: RouteRecord[];
  vehicles: { id: string; regNo: string; type: string; driverId: string | null; attendant: string; attendantPhone: string }[];
  drivers: { id: string; name: string; phone: string }[];
  trips: TripRecord[];
  telemetry: TelemetryRecord[];
  leaves: LeaveRecord[];
  notices: NoticeRecord[];
  calendar: CalendarEventRecord[];
  complaints: ComplaintRecord[];
}

function fmtT(iso?: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
}

export function ParentPortal() {
  const [data, setData] = useState<ParentPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState<Lang>("en");
  const [shift, setShift] = useState<"AM" | "PM">("PM");
  const [aiOpen, setAiOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Child link state
  const [linkPhone, setLinkPhone] = useState("");
  const [linking, setLinking] = useState(false);

  // Modals
  const [leaveStudentId, setLeaveStudentId] = useState<string | null>(null);
  const [leaveKind, setLeaveKind] = useState<"absent" | "parent_pickup" | "parent_drop">("absent");
  const [leaveFrom, setLeaveFrom] = useState("");
  const [leaveTo, setLeaveTo] = useState("");
  const [leaveTrips, setLeaveTrips] = useState<"both" | "AM" | "PM">("both");
  const [leaveReason, setLeaveReason] = useState("");

  const [compStudentId, setCompStudentId] = useState<string | null>(null);
  const [compAbout, setCompAbout] = useState<"Bus" | "Driver" | "Attendant" | "Timing">("Bus");
  const [compCat, setCompCat] = useState("Bus delayed");
  const [compDesc, setCompDesc] = useState("");

  const [locStudentId, setLocStudentId] = useState<string | null>(null);
  const [locLat, setLocLat] = useState("17.3951");
  const [locLng, setLocLng] = useState("78.4404");

  const L = (k: string) => TR[lang]?.[k] || k;

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/portal", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setData(json);
        if (json.today) {
          setLeaveFrom((prev) => prev || json.today);
          setLeaveTo((prev) => prev || json.today);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }

  async function linkChild(phoneVal: string) {
    setLinking(true);
    try {
      const res = await fetch("/api/parent/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneVal }),
      });
      const json = await res.json();
      if (!res.ok) {
        notify(json.error || "Could not link child");
        return;
      }
      notify(json.message);
      await load();
    } finally {
      setLinking(false);
    }
  }

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    if (!leaveStudentId) return;
    const res = await fetch("/api/leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentId: leaveStudentId,
        fromDate: leaveFrom,
        toDate: leaveTo,
        trips: leaveTrips,
        kind: leaveKind,
        reason: leaveReason,
      }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Failed to save absence");
    setLeaveStudentId(null);
    setLeaveReason("");
    notify(json.message);
    await load();
  }

  async function cancelLeave(id: string) {
    const res = await fetch(`/api/leaves?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      notify("Absence request cancelled");
      await load();
    }
  }

  async function submitComplaint(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/complaints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        about: compAbout,
        category: compCat,
        description: compDesc,
        studentId: compStudentId,
      }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Failed to submit complaint");
    setCompStudentId(null);
    setCompDesc("");
    notify("Complaint submitted to GTS Transport Office");
    await load();
  }

  async function saveLocation(e: React.FormEvent) {
    e.preventDefault();
    if (!locStudentId) return;
    const res = await fetch("/api/students", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId: locStudentId, lat: Number(locLat), lng: Number(locLng) }),
    });
    if (res.ok) {
      setLocStudentId(null);
      notify("Home pickup location saved");
      await load();
    }
  }

  if (loading || !data) {
    return <main className="page-title-row" style={{ maxWidth: 980, margin: "40px auto" }}>
      <BackButton />
      <p className="muted">Loading Parent Portal…</p>
    </main>;
  }

  return (
    <div className="portal-shell">
      <main className="portal-enter" style={{ maxWidth: 980 }}>
        {/* Premia Banner */}
        <div className="p-banner">
          <PortalLogo style={{ width: "auto", height: 54 }} />
          <div>
            <div className="page-title-row">
              <BackButton />
              <b style={{ fontSize: 16 }}>Parent App · {L("Track my child")}</b>
            </div>
            <span className="muted" style={{ fontSize: 12.5 }}>{data.school.name}, {data.school.area} · Signed in as {data.user.fullName}</span>
          </div>
          <div className="row" style={{ marginLeft: "auto" }}>
            <div className="seg">
              {([["en", "English"], ["te", "తెలుగు"], ["hi", "हिन्दी"]] as const).map(([code, label]) => (
                <button key={code} type="button" aria-pressed={lang === code} onClick={() => setLang(code)}>
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className="btn aibtn" onClick={() => setAiOpen(true)}>
              ✦ {L("Ask GTS AI")}
            </button>
            <a className="btn" href="/api/auth/logout">Sign out</a>
          </div>
        </div>

        {/* Notices */}
        {data.notices.slice(0, 2).map((n) => (
          <div key={n.id} className="banner info">
            <div>
              <b>{L("Notice from GTS")} · {fmtT(n.at)}</b>
              <div>{n.text}</div>
            </div>
          </div>
        ))}

        {/* Child Linker if no child linked yet */}
        {data.students.length === 0 ? (
          <section className="panel">
            <h2>Link your child&apos;s transport profile</h2>
            <p className="sub">
              For child data privacy (DPDP Act), enter the 10-digit parent mobile number registered with The Premia Academy to view only your child&apos;s bus &amp; live location.
            </p>
            <form
              className="row"
              style={{ marginTop: 14 }}
              onSubmit={(e) => {
                e.preventDefault();
                linkChild(linkPhone);
              }}
            >
              <input
                type="tel"
                placeholder="Registered parent mobile number"
                value={linkPhone}
                onChange={(e) => setLinkPhone(e.target.value)}
                style={{ minWidth: 260 }}
                required
              />
              <button className="btn pri" type="submit" disabled={linking}>
                {linking ? "Linking…" : "Link child account"}
              </button>
            </form>
          </section>
        ) : (
          data.students.map((kid) => {
            const route = data.routes.find((r) => r.id === kid.routeId);
            const vehicle = data.vehicles.find((v) => v.id === route?.vehicleId);
            const driver = data.drivers.find((d) => d.id === vehicle?.driverId);
            const stopObj = route?.stops.find((s) => s.name === kid.stop);
            const amTrip = data.trips.find((t) => t.routeId === route?.id && t.shift === "AM");
            const pmTrip = data.trips.find((t) => t.routeId === route?.id && t.shift === "PM");
            const amLog = amTrip?.log?.[kid.id];
            const pmLog = pmTrip?.log?.[kid.id];
            const activeTrip = shift === "AM" ? amTrip : pmTrip;
            const liveTelemetry = vehicle ? data.telemetry.find((tl) => tl.vehicleId === vehicle.id) : null;
            const isRunning = Boolean(activeTrip?.startedAt && !activeTrip?.endedAt);
            const tripState = !activeTrip ? "idle" : activeTrip.endedAt ? "ended" : "running";
            const kidLeaves = data.leaves.filter((l) => l.studentId === kid.id);

            return (
              <section key={kid.id} className="panel">
                <div className="row between" style={{ borderBottom: "1px solid var(--line)", paddingBottom: 12, marginBottom: 14 }}>
                  <div>
                    <h2 style={{ fontSize: 19 }}>{kid.name}</h2>
                    <p className="sub">{kid.cls} · {data.school.name}</p>
                  </div>
                  <div className="row">
                    {vehicle && <span className="plate">{vehicle.regNo}</span>}
                    <button
                      type="button"
                      className={`btn sm ${kid.lat != null ? "" : "pri"}`}
                      onClick={() => {
                        setLocStudentId(kid.id);
                        setLocLat(String(kid.lat ?? 17.3951));
                        setLocLng(String(kid.lng ?? 78.4404));
                      }}
                    >
                      📍 {kid.lat != null ? L("Home location saved") : L("Set home pickup location")}
                    </button>
                    <button type="button" className="btn sm pri" onClick={() => setLeaveStudentId(kid.id)}>
                      {L("Absent / I will pick up")}
                    </button>
                    <button type="button" className="btn sm" onClick={() => setCompStudentId(kid.id)}>
                      {L("Raise a complaint")}
                    </button>
                  </div>
                </div>

                {/* Informed leaves */}
                {kidLeaves.length > 0 && (
                  <div className="banner info" style={{ display: "block" }}>
                    <b>Informed absence / pickup</b>
                    {kidLeaves.map((lv) => (
                      <div key={lv.id} className="row between" style={{ marginTop: 6 }}>
                        <span>
                          {lv.fromDate}{lv.toDate !== lv.fromDate ? ` → ${lv.toDate}` : ""} ·{" "}
                          {lv.kind === "absent" ? "Absent" : lv.kind === "parent_pickup" ? "Parent will pick up" : "Parent will drop"}{" "}
                          ({lv.trips}){lv.reason ? ` · ${lv.reason}` : ""}
                        </span>
                        <button type="button" className="btn sm" onClick={() => cancelLeave(lv.id)}>
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Map + Live Status (Privacy rule #11: GPS shown ONLY while trip is running) */}
                {route && (
                  <div style={{ background: "var(--sunk)", border: "1px solid var(--line)", borderRadius: 10, padding: 14, marginBottom: 16 }}>
                    <div className="row between" style={{ marginBottom: 8 }}>
                      <div className="seg">
                        <button type="button" aria-pressed={shift === "AM"} onClick={() => setShift("AM")}>
                          {L("Morning pickup")}
                        </button>
                        <button type="button" aria-pressed={shift === "PM"} onClick={() => setShift("PM")}>
                          {L("Afternoon drop")}
                        </button>
                      </div>
                      <span className="muted" style={{ fontSize: 13 }}>
                        Your stop: <b>{kid.stop}</b> ({shift === "AM" ? stopObj?.time : stopObj?.pmTime || "15:45"})
                      </span>
                    </div>

                    <RouteMapSvg
                      stops={route.stops}
                      schoolName={data.school.name}
                      busRegNo={vehicle?.regNo}
                      shift={shift}
                      tripStatus={tripState}
                      progressIndex={isRunning ? 1 : -1}
                      myStop={kid.stop}
                      showBus={isRunning}
                    />

                    <div className="row between" style={{ marginTop: 10 }}>
                      <div>
                        {tripState === "running" ? (
                          <span className="chip live">
                            ● Bus running · 1 stop away · arriving in about 4 min
                          </span>
                        ) : tripState === "ended" ? (
                          <span className="chip ok">Trip completed {fmtT(activeTrip?.endedAt)}</span>
                        ) : (
                          <span className="chip">Bus has not started the {shift === "AM" ? "morning pickup" : "afternoon drop"} yet</span>
                        )}
                      </div>
                      {isRunning && liveTelemetry && (
                        <div className="row">
                          <span className="chip ok">Bus GPS live · {Math.round(liveTelemetry.speed)} km/h</span>
                          <a
                            className="btn sm"
                            target="_blank"
                            rel="noopener noreferrer"
                            href={`https://www.google.com/maps?q=${liveTelemetry.lat},${liveTelemetry.lng}`}
                          >
                            Maps
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Morning & Afternoon Timelines + Drop OTP */}
                <div className="grid">
                  <div>
                    <h3 style={{ marginBottom: 10 }}>{L("Morning")}</h3>
                    <ol className="timeline">
                      <li className={amTrip?.startedAt ? "done" : ""}>
                        <b>{L("Bus started")}</b>
                        <div className="muted">{amTrip?.startedAt ? fmtT(amTrip.startedAt) : L("Not started yet")}</div>
                      </li>
                      <li className={amLog?.boardAt || amLog?.status === "absent" ? "done" : ""}>
                        <b>{amLog?.status === "absent" ? "Marked absent" : L("Boarded the bus")}</b>
                        <div className="muted">
                          {amLog?.boardAt
                            ? `${fmtT(amLog.boardAt)} at ${amLog.boardStop || kid.stop}${amLog.rfid ? " · RFID" : ""}`
                            : amLog?.status === "absent"
                            ? fmtT(amLog.at)
                            : `${L("Waiting at")} ${kid.stop}`}
                        </div>
                      </li>
                      <li className={amLog?.dropAt ? "done" : ""}>
                        <b>{L("Reached school")}</b>
                        <div className="muted">{amLog?.dropAt ? `${fmtT(amLog.dropAt)} · ${data.school.name}` : "—"}</div>
                      </li>
                    </ol>
                  </div>

                  <div>
                    <h3 style={{ marginBottom: 10 }}>{L("Afternoon")}</h3>
                    <ol className="timeline">
                      <li className={pmLog?.boardAt ? "done" : ""}>
                        <b>{L("Boarded at school")}</b>
                        <div className="muted">
                          {pmLog?.boardAt
                            ? `${fmtT(pmLog.boardAt)}${pmLog.rfid ? " · RFID tapped" : ""}`
                            : "Not boarded yet"}
                        </div>
                      </li>
                      <li className={pmLog?.dropAt ? "done" : ""}>
                        <b>{pmLog?.status === "returned" ? "Returned to school" : L("Handed over at stop")}</b>
                        <div className="muted">
                          {pmLog?.dropAt
                            ? `${fmtT(pmLog.dropAt)} at ${pmLog.dropStop || kid.stop}${pmLog.otpOk ? " · OTP verified" : ""}`
                            : "—"}
                        </div>
                      </li>
                    </ol>

                    {pmLog?.boardAt && !pmLog?.dropAt && pmLog?.otp && (
                      <div style={{ marginTop: 10 }}>
                        <div className="muted" style={{ fontSize: 12.5, marginBottom: 4 }}>
                          {L("Drop OTP · share only with the attendant when you receive your child")}
                        </div>
                        <span className="otp-big">{pmLog.otp}</span>
                      </div>
                    )}
                  </div>

                  <div style={{ background: "var(--sunk)", padding: 14, borderRadius: 10 }}>
                    <h3 style={{ marginBottom: 8 }}>Bus &amp; Staff Details</h3>
                    <div style={{ display: "grid", gap: 6, fontSize: 13.5 }}>
                      <div><span className="muted">{L("Route")}:</span> <b>{route?.name || "—"}</b></div>
                      <div><span className="muted">{L("Stop")}:</span> <b>{kid.stop}</b> ({stopObj?.time || "07:10"})</div>
                      <div><span className="muted">{L("Driver")}:</span> <b>{driver?.name || "—"}</b> <span className="muted">{driver?.phone}</span></div>
                      <div><span className="muted">{L("Attendant")}:</span> <b>{vehicle?.attendant || "—"}</b> <span className="muted">{vehicle?.attendantPhone}</span></div>
                      <div><span className="muted">School Office:</span> <b>{data.school.contactPhone}</b></div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })
        )}

        {/* Calendar & My Complaints */}
        <div className="grid">
          <section className="panel">
            <h2 style={{ marginBottom: 10 }}>{L("School calendar")}</h2>
            {data.calendar.length === 0 ? (
              <p className="muted">No upcoming events.</p>
            ) : (
              <table>
                <tbody>
                  {data.calendar.map((c) => (
                    <tr key={c.id}>
                      <td><b>{c.date}</b></td>
                      <td>{c.title}{c.time ? ` · ${c.time}` : ""}</td>
                      <td>
                        <span className={`chip ${c.noTransport ? "bad" : "live"}`}>
                          {c.noTransport ? "No transport" : c.type}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="panel">
            <div className="row between" style={{ marginBottom: 10 }}>
              <h2>{L("My complaints")}</h2>
              {data.students[0] && (
                <button type="button" className="btn sm" onClick={() => setCompStudentId(data.students[0].id)}>
                  + {L("Raise a complaint")}
                </button>
              )}
            </div>
            {data.complaints.length === 0 ? (
              <p className="muted">No complaints raised.</p>
            ) : (
              <table>
                <thead>
                  <tr><th>Category</th><th>Details</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {data.complaints.map((c) => (
                    <tr key={c.id}>
                      <td><b>{c.about}</b> · {c.category}</td>
                      <td>
                        {c.description}
                        {c.notes.length > 0 && (
                          <div className="muted" style={{ fontSize: 12 }}>GTS note: {c.notes[c.notes.length - 1].text}</div>
                        )}
                      </td>
                      <td>
                        <span className={`chip ${c.status === "Resolved" ? "ok" : c.status === "In progress" ? "warn" : "bad"}`}>
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

      </main>
      <PortalFooter area="Parent Portal" />

      {/* Absence Modal */}
      {leaveStudentId && (
        <div className="modal-bg" onClick={() => setLeaveStudentId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Inform absence or pickup</h2>
            <form onSubmit={submitLeave} style={{ display: "grid", gap: 12 }}>
              <div className="seg">
                {([
                  ["absent", "Absent (not travelling)"],
                  ["parent_pickup", "I will pick up from school"],
                  ["parent_drop", "I will drop at school"],
                ] as const).map(([k, lbl]) => (
                  <button key={k} type="button" aria-pressed={leaveKind === k} onClick={() => setLeaveKind(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="row">
                <label style={{ flex: 1 }}>
                  <div className="muted" style={{ fontSize: 12 }}>From date</div>
                  <input type="date" value={leaveFrom} onChange={(e) => setLeaveFrom(e.target.value)} required style={{ width: "100%" }} />
                </label>
                <label style={{ flex: 1 }}>
                  <div className="muted" style={{ fontSize: 12 }}>To date</div>
                  <input type="date" value={leaveTo} onChange={(e) => setLeaveTo(e.target.value)} required style={{ width: "100%" }} />
                </label>
              </div>
              <label>
                <div className="muted" style={{ fontSize: 12 }}>Which trips</div>
                <select value={leaveTrips} onChange={(e) => setLeaveTrips(e.target.value as "both" | "AM" | "PM")} style={{ width: "100%" }}>
                  <option value="both">Both (morning &amp; afternoon)</option>
                  <option value="AM">Morning pickup only</option>
                  <option value="PM">Afternoon drop only</option>
                </select>
              </label>
              <input
                type="text"
                placeholder="Reason (optional, e.g. Unwell / family event)"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
              />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setLeaveStudentId(null)}>Cancel</button>
                <button type="submit" className="btn pri">Send to driver</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complaint Modal */}
      {compStudentId && (
        <div className="modal-bg" onClick={() => setCompStudentId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Raise a complaint</h2>
            <form onSubmit={submitComplaint} style={{ display: "grid", gap: 12 }}>
              <div className="seg">
                {(["Bus", "Driver", "Attendant", "Timing"] as const).map((ab) => (
                  <button
                    key={ab}
                    type="button"
                    aria-pressed={compAbout === ab}
                    onClick={() => {
                      setCompAbout(ab);
                      setCompCat(COMPLAINT_CATEGORIES[ab][0]);
                    }}
                  >
                    {ab}
                  </button>
                ))}
              </div>
              <select value={compCat} onChange={(e) => setCompCat(e.target.value)}>
                {COMPLAINT_CATEGORIES[compAbout].map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <textarea
                rows={3}
                placeholder="Describe the issue…"
                value={compDesc}
                onChange={(e) => setCompDesc(e.target.value)}
                required
              />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setCompStudentId(null)}>Cancel</button>
                <button type="submit" className="btn pri">Submit complaint</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Home Location Modal */}
      {locStudentId && (
        <div className="modal-bg" onClick={() => setLocStudentId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 8 }}>Set home pickup location</h2>
            <p className="sub" style={{ marginBottom: 12 }}>
              Helps GTS plan the nearest stop and accurate bus ETA.
            </p>
            <form onSubmit={saveLocation} style={{ display: "grid", gap: 12 }}>
              <div className="row">
                <label style={{ flex: 1 }}>
                  <div className="muted" style={{ fontSize: 12 }}>Latitude</div>
                  <input type="text" value={locLat} onChange={(e) => setLocLat(e.target.value)} required style={{ width: "100%" }} />
                </label>
                <label style={{ flex: 1 }}>
                  <div className="muted" style={{ fontSize: 12 }}>Longitude</div>
                  <input type="text" value={locLng} onChange={(e) => setLocLng(e.target.value)} required style={{ width: "100%" }} />
                </label>
              </div>
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setLocStudentId(null)}>Cancel</button>
                <button type="submit" className="btn pri">Save location</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AiCopilotDrawer open={aiOpen} onClose={() => setAiOpen(false)} mode="parent" lang={lang} onMutated={load} />

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50, boxShadow: "var(--sh-2)" }}>
          {toast}
        </div>
      )}
    </div>
  );
}
