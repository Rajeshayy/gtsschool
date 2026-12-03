"use client";

import { BackButton } from "@/components/BackButton";
import { PortalLogo } from "@/components/PortalLogo";
import { PortalFooter } from "./PortalFooter";
import { useCallback, useEffect, useState } from "react";
import { PT_ITEMS } from "@/lib/db/constants";
import type {
  CalendarEventRecord,
  LeaveRecord,
  MaintenanceJobRecord,
  PreTripCheckRecord,
  RouteRecord,
  StudentRecord,
  TelemetryRecord,
  TripRecord,
  VehicleRecord,
} from "@/lib/db/types";
import { RouteMapSvg } from "./RouteMapSvg";

interface DriverPortalData {
  user: { id: string; fullName: string; email: string; vehicleId: string | null };
  today: string;
  school: { id: string; name: string; startTime: string; endTime: string; thresholds: { overspeedKmh: number } };
  allVehicles: { id: string; regNo: string; type: string; inWorkshop: boolean }[];
  vehicle: VehicleRecord | null;
  routes: RouteRecord[];
  students: StudentRecord[];
  trips: TripRecord[];
  checks: PreTripCheckRecord[];
  leaves: LeaveRecord[];
  telemetry: TelemetryRecord[];
  jobs: MaintenanceJobRecord[];
  calendar: CalendarEventRecord[];
}

function fmtT(iso?: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
}

export function DriverPortal({ standalone = true }: { standalone?: boolean }) {
  const Content = standalone ? "main" : "div";
  const [data, setData] = useState<DriverPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [shift, setShift] = useState<"AM" | "PM">("PM");
  const [routeId, setRouteId] = useState<string>("");
  const [toast, setToast] = useState<string | null>(null);
  const [voiceOn, setVoiceOn] = useState(false);

  // Pre-trip check modal
  const [ptOpen, setPtOpen] = useState(false);
  const [ptItems, setPtItems] = useState<Record<string, "ok" | "fail">>({});
  const [ptNote, setPtNote] = useState("");

  // OTP modal/inline state
  const [otpStudentId, setOtpStudentId] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState("");

  // SOS modal
  const [sosOpen, setSosOpen] = useState(false);

  // End trip seat check warning
  const [endConfirmMsg, setEndConfirmMsg] = useState<string | null>(null);

  // Fuel & problem modals
  const [fuelOpen, setFuelOpen] = useState(false);
  const [fuelLitres, setFuelLitres] = useState("45");
  const [fuelAmount, setFuelAmount] = useState("4300");
  const [fuelOdo, setFuelOdo] = useState("");
  const [fuelNote, setFuelNote] = useState("");

  const [jobOpen, setJobOpen] = useState(false);
  const [jobType, setJobType] = useState("Brakes");
  const [jobDesc, setJobDesc] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/portal", { cache: "no-store" });
      if (res.ok) {
        const json: DriverPortalData = await res.json();
        setData(json);
        if (json.routes.length > 0) {
          setRouteId((prev) => (prev && json.routes.some((r) => r.id === prev) ? prev : json.routes[0].id));
        }
        if (json.vehicle) {
          const defaultOdo = String(json.vehicle.odo + 120);
          setFuelOdo((prev) => prev || defaultOdo);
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
    setTimeout(() => setToast(null), 4000);
  }

  function speak(msg: string) {
    if (!voiceOn || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(msg);
      u.lang = "en-IN";
      window.speechSynthesis.speak(u);
    } catch {
      /* ignore speech error */
    }
  }

  async function selectBus(vehicleId: string) {
    const res = await fetch("/api/driver/bus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vehicleId }),
    });
    if (res.ok) {
      setRouteId("");
      await load();
      notify("Switched assigned bus");
    }
  }

  async function submitPreTrip(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.vehicle) return;
    const res = await fetch("/api/checks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vehicleId: data.vehicle.id,
        shift,
        items: ptItems,
        note: ptNote,
      }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Please complete all 13 items.");
    setPtOpen(false);
    setPtNote("");
    notify(
      json.blocked
        ? `Trip blocked: ${json.criticalFails.join(", ")} — transport manager alerted`
        : "Pre-trip check passed — you can now start the trip"
    );
    await load();
  }

  async function startTrip() {
    if (!data?.vehicle || !routeId) return;
    const res = await fetch("/api/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", routeId, vehicleId: data.vehicle.id, shift }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Cannot start trip");
    notify("Trip started");
    speak(`${shift === "AM" ? "Morning pickup" : "Afternoon drop"} started`);
    await load();
  }

  async function endTrip(tripId: string, force = false) {
    const res = await fetch("/api/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "end", tripId, force }),
    });
    const json = await res.json();
    if (!res.ok) {
      if (res.status === 409) {
        setEndConfirmMsg(json.error);
        return;
      }
      return notify(json.error || "Failed to end trip");
    }
    setEndConfirmMsg(null);
    notify(force ? "Trip ended · Left-on-bus alert raised!" : "Trip ended cleanly");
    await load();
  }

  async function markStudent(tripId: string, studentId: string, kind: string, otp?: string) {
    const res = await fetch("/api/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark", tripId, studentId, kind, otp }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Action failed");
    setOtpStudentId(null);
    setOtpInput("");
    await load();
  }

  async function tapRfid(studentRfid: string) {
    if (!data?.vehicle) return;
    const res = await fetch("/api/rfid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid: studentRfid, vehicleId: data.vehicle.id, shift }),
    });
    const json = await res.json();
    if (res.ok) notify(json.message);
    await load();
  }

  async function sendSos(tripId?: string) {
    if (!data?.vehicle) return;
    await fetch("/api/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sos", vehicleId: data.vehicle.id, tripId }),
    });
    setSosOpen(false);
    notify("SOS sent! School & GTS Control Room alerted.");
    await load();
  }

  async function submitFuel(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.vehicle) return;
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "log_fuel",
        vehicleId: data.vehicle.id,
        litres: Number(fuelLitres),
        amount: Number(fuelAmount),
        odo: Number(fuelOdo),
        note: fuelNote,
      }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Failed to save fuel");
    setFuelOpen(false);
    setFuelNote("");
    notify("Diesel fill logged");
    await load();
  }

  async function submitJob(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.vehicle) return;
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_job", vehicleId: data.vehicle.id, type: jobType, desc: jobDesc }),
    });
    const json = await res.json();
    if (!res.ok) return notify(json.error || "Failed to report issue");
    setJobOpen(false);
    setJobDesc("");
    notify("Bus problem reported to Transport Manager");
    await load();
  }

  if (loading || !data) {
    return <Content className="portal-enter" style={{ maxWidth: 980, margin: "40px auto" }}>
      <div className="page-title-row">
        {standalone && <BackButton />}
        <p className="muted">Loading Driver Portal…</p>
      </div>
    </Content>;
  }

  const v = data.vehicle;
  const route = data.routes.find((r) => r.id === routeId) || data.routes[0];
  const trip = route ? data.trips.find((t) => t.routeId === route.id && t.shift === shift) : undefined;
  const check = v ? data.checks.find((c) => c.vehicleId === v.id && c.shift === shift) : undefined;
  const criticalFails = check ? PT_ITEMS.filter((it) => it.critical && check.items[it.key] === "fail") : [];
  const checkBlocked = criticalFails.length > 0;

  const baseKids = route ? data.students.filter((s) => s.routeId === route.id) : [];
  const kids = shift === "PM" ? [...baseKids].reverse() : baseKids;
  const log = trip?.log || {};
  const tl = data.telemetry[0];

  const todayLeaves = kids.filter((k) =>
    data.leaves.some((l) => l.studentId === k.id && l.fromDate <= data.today && l.toDate >= data.today && (l.trips === "both" || l.trips === shift))
  );
  const holiday = data.calendar.find((c) => c.date === data.today && c.noTransport);

  const nBoarded = kids.filter((k) => log[k.id]?.boardAt).length;
  const nDropped = kids.filter((k) => log[k.id]?.dropAt).length;
  const nAbsent = kids.filter((k) => log[k.id]?.status === "absent" || todayLeaves.some((l) => l.id === k.id)).length;

  return (
    <div className={standalone ? "portal-shell" : undefined}>
      <Content className={standalone ? "portal-enter" : undefined} style={standalone ? { maxWidth: 980 } : undefined}>
        {/* Premia Banner */}
        <div className="p-banner">
          <PortalLogo style={{ width: "auto", height: 54 }} />
          <div>
            <div className="page-title-row">
              {standalone && <BackButton />}
              <b style={{ fontSize: 16 }}>Driver App · Today&apos;s trip</b>
            </div>
            <span className="muted" style={{ fontSize: 12.5 }}>{data.today} · Signed in as {data.user.fullName}</span>
          </div>
          <div className="row" style={{ marginLeft: "auto" }}>
            <select aria-label="Select bus" value={v?.id || ""} onChange={(e) => selectBus(e.target.value)}>
              {data.allVehicles.map((av) => (
                <option key={av.id} value={av.id}>
                  {av.regNo} ({av.type}){av.inWorkshop ? " · Workshop" : ""}
                </option>
              ))}
            </select>
            <div className="seg">
              <button type="button" aria-pressed={shift === "AM"} onClick={() => setShift("AM")}>Morning pickup</button>
              <button type="button" aria-pressed={shift === "PM"} onClick={() => setShift("PM")}>Afternoon drop</button>
            </div>
            <a className="btn" href="/api/auth/logout">Sign out</a>
          </div>
        </div>

        {/* Advance Leaves Banner */}
        {todayLeaves.length > 0 && (
          <div className="banner info">
            <div>
              <b>{todayLeaves.length} parent(s) informed in advance</b> — don&apos;t wait at their stop:{" "}
              {todayLeaves.map((k) => `${k.name} (${k.stop})`).join(", ")}
            </div>
          </div>
        )}

        {/* Workshop / Holiday Banners */}
        {holiday && (
          <div className="banner">
            <b>{holiday.title}</b> — No transport scheduled today.
          </div>
        )}
        {v?.inWorkshop && (
          <div className="banner">
            <b>{v.regNo} is marked in workshop.</b> Do not operate with children; contact GTS Transport Office for a substitute bus.
          </div>
        )}

        {/* Driver Tech Controls Bar */}
        <div className="panel" style={{ padding: "10px 14px" }}>
          <div className="row between">
            <div className="row">
              <button type="button" className="btn sos" onClick={() => setSosOpen(true)}>SOS</button>
              <button
                type="button"
                className={`btn sm ${voiceOn ? "ok" : ""}`}
                onClick={() => {
                  const next = !voiceOn;
                  setVoiceOn(next);
                  if (next) speak("Voice guidance enabled");
                }}
              >
                {voiceOn ? "🔊 Voice guidance on" : "Voice guidance"}
              </button>
              <span className={`spd ${(tl?.speed || 0) > data.school.thresholds.overspeedKmh ? "over" : ""}`}>
                {Math.round(tl?.speed || 0)} km/h
              </span>
              <span className="muted" style={{ fontSize: 12 }}>from bus GPS · limit {data.school.thresholds.overspeedKmh}</span>
              {trip?.sos && !trip.sos.resolvedAt && <span className="chip bad">SOS sent {fmtT(trip.sos.at)}</span>}
            </div>
            <div className="row">
              <button type="button" className="btn sm" onClick={() => setFuelOpen(true)}>Add diesel fill</button>
              <button type="button" className="btn sm" onClick={() => setJobOpen(true)}>Report bus problem</button>
            </div>
          </div>
        </div>

        {/* Route Header & Pre-trip / Start / End Gate */}
        {!route ? (
          <section className="panel">
            <h3>No route assigned to {v?.regNo || "this bus"}</h3>
            <p className="muted">Select another bus from the top selector or ask the transport office to allot a route.</p>
          </section>
        ) : (
          <>
            <div className="trip-head" style={{ marginBottom: 14 }}>
              <div>
                <div className="row" style={{ gap: 8 }}>
                  {v && <span className="plate">{v.regNo}</span>}
                  <h2>{route.name}</h2>
                </div>
                <div style={{ color: "#d7e0f7", marginTop: 4, fontSize: 13 }}>
                  {data.school.name} · {shift === "AM" ? "Morning pickup → school" : "School → afternoon drop"}
                </div>
              </div>

              <div className="row">
                {!trip ? (
                  !check ? (
                    <button
                      type="button"
                      className="btn pri"
                      style={{ background: "#C12C2E", borderColor: "#C12C2E", padding: "10px 18px", fontSize: 15 }}
                      onClick={() => {
                        setPtItems({});
                        setPtOpen(true);
                      }}
                    >
                      Pre-trip check
                    </button>
                  ) : checkBlocked ? (
                    <div className="row">
                      <span className="chip bad">Blocked: {criticalFails.map((c) => c.label).join(", ")}</span>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setPtItems({ ...check.items });
                          setPtOpen(true);
                        }}
                      >
                        Re-check
                      </button>
                    </div>
                  ) : (
                    <div className="row">
                      <span className="chip ok">Check OK</span>
                      <button type="button" className="btn ok" style={{ padding: "10px 18px", fontSize: 15 }} onClick={startTrip}>
                        Start trip
                      </button>
                    </div>
                  )
                ) : trip.endedAt ? (
                  <span className="chip ok">Trip completed {fmtT(trip.endedAt)}</span>
                ) : (
                  <div className="row">
                    <span className="chip live">Running since {fmtT(trip.startedAt)}</span>
                    <button type="button" className="btn" onClick={() => endTrip(trip.id, false)}>
                      End trip
                    </button>
                  </div>
                )}
              </div>
            </div>

            {endConfirmMsg && trip && !trip.endedAt && (
              <div className="banner">
                <div><b>Seat check warning:</b> {endConfirmMsg}</div>
                <div className="row">
                  <button type="button" className="btn sm" onClick={() => setEndConfirmMsg(null)}>Go back &amp; tap out</button>
                  <button type="button" className="btn sm danger" onClick={() => endTrip(trip.id, true)}>End anyway (raises alert)</button>
                </div>
              </div>
            )}

            {/* KPIs */}
            <div className="stats">
              <div className="stat"><span>Students</span><b>{kids.length}</b></div>
              <div className="stat"><span>Boarded</span><b>{nBoarded}</b></div>
              <div className="stat"><span>{shift === "AM" ? "At school" : "Dropped"}</span><b>{nDropped}</b></div>
              <div className="stat"><span>Absent</span><b>{nAbsent}</b></div>
            </div>

            {/* Route Map & Navigate */}
            <section className="panel">
              <div className="row between" style={{ marginBottom: 10 }}>
                <span className="chip ok">Bus GPS device online · {Math.round(tl?.speed || 0)} km/h</span>
                <a
                  className="btn sm"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent((route.stops[0]?.name || "Attapur") + ", Hyderabad")}`}
                >
                  Navigate route
                </a>
              </div>
              <RouteMapSvg
                stops={route.stops}
                schoolName={data.school.name}
                busRegNo={v?.regNo}
                shift={shift}
                tripStatus={!trip ? "idle" : trip.endedAt ? "ended" : "running"}
                progressIndex={trip && !trip.endedAt ? 1 : -1}
                showBus={Boolean(trip && !trip.endedAt)}
              />
            </section>

            {/* Reached school AM bulk drop */}
            {trip && !trip.endedAt && shift === "AM" && nBoarded > nDropped && (
              <div className="banner info">
                <div>Reached {data.school.name}? Mark all {nBoarded - nDropped} boarded students as dropped at school.</div>
                <button type="button" className="btn pri" onClick={() => markStudent(trip.id, "", "am_drop_all")}>
                  Reached school · drop {nBoarded - nDropped}
                </button>
              </div>
            )}

            {/* Student Manifest */}
            <section className="panel" style={{ padding: 0 }}>
              {kids.map((k, idx) => {
                const e = log[k.id];
                const lv = data.leaves.find(
                  (l) => l.studentId === k.id && l.fromDate <= data.today && l.toDate >= data.today && (l.trips === "both" || l.trips === shift)
                );
                const live = Boolean(trip && !trip.endedAt);

                return (
                  <div
                    key={k.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "auto 1fr auto",
                      gap: "8px 12px",
                      alignItems: "center",
                      padding: "12px 16px",
                      borderTop: idx === 0 ? "none" : "1px solid var(--line)",
                    }}
                  >
                    <span style={{ width: 26, height: 26, borderRadius: "50%", background: "var(--sunk)", display: "grid", placeItems: "center", fontWeight: 600, fontSize: 12 }}>
                      {idx + 1}
                    </span>
                    <div>
                      <b>{k.name}</b> <span className="muted">{k.cls}</span>
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        Stop: {k.stop} · Parent: {k.parentName} ({k.parentPhone}) · RFID: <span style={{ fontFamily: "monospace" }}>{k.rfid}</span>
                      </div>
                      {otpStudentId === k.id && live && (
                        <div className="row" style={{ marginTop: 8, background: "var(--sunk)", padding: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 12.5 }}>Enter 4-digit parent Drop OTP (demo OTP: <b>{e?.otp}</b>):</span>
                          <input
                            type="text"
                            maxLength={4}
                            value={otpInput}
                            onChange={(ev) => setOtpInput(ev.target.value)}
                            placeholder="••••"
                            style={{ width: 90, textAlign: "center", fontWeight: 700, fontFamily: "monospace" }}
                          />
                          <button type="button" className="btn sm ok" onClick={() => markStudent(trip!.id, k.id, "drop_otp", otpInput)}>
                            Verify &amp; drop
                          </button>
                          <button type="button" className="btn sm" onClick={() => markStudent(trip!.id, k.id, "returned")}>
                            Parent not at stop · return to school
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="row">
                      {e?.status === "absent" ? (
                        <>
                          <span className="chip">Absent</span>
                          {live && <button type="button" className="btn sm" onClick={() => markStudent(trip!.id, k.id, "undo")}>Undo</button>}
                        </>
                      ) : e?.status === "returned" ? (
                        <span className="chip warn">Returned to school {fmtT(e.dropAt)}</span>
                      ) : e?.dropAt ? (
                        <span className="chip ok">{shift === "AM" ? "At school" : "Dropped"} {fmtT(e.dropAt)}{e.otpOk ? " · OTP ✓" : ""}</span>
                      ) : e?.boardAt ? (
                        <>
                          <span className="chip live">Boarded {fmtT(e.boardAt)}{e.rfid ? " · RFID" : ""}</span>
                          {live && shift === "AM" && (
                            <button type="button" className="btn sm" onClick={() => markStudent(trip!.id, k.id, "undo")}>Undo</button>
                          )}
                          {live && shift === "PM" && (
                            <button type="button" className="btn sm ok" onClick={() => { setOtpStudentId(k.id); setOtpInput(""); }}>
                              Drop · enter OTP
                            </button>
                          )}
                        </>
                      ) : lv ? (
                        <>
                          <span className="chip warn">Parent: {lv.kind === "absent" ? "not travelling" : "parent pickup"}</span>
                          {live && <button type="button" className="btn sm" onClick={() => markStudent(trip!.id, k.id, "board")}>Boarded anyway</button>}
                        </>
                      ) : (
                        <>
                          <span className="chip">Waiting</span>
                          {live && (
                            <>
                              <button type="button" className="btn sm pri" onClick={() => markStudent(trip!.id, k.id, "board")}>Boarded</button>
                              <button type="button" className="btn sm" onClick={() => tapRfid(k.rfid)}>RFID Tap</button>
                              <button type="button" className="btn sm" onClick={() => markStudent(trip!.id, k.id, "absent")}>Absent</button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          </>
        )}

      </Content>
      {standalone && <PortalFooter area="Driver Portal" />}

      {/* 13-point Pre-trip Check Modal */}
      {ptOpen && v && (
        <div className="modal-bg" onClick={() => setPtOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="row between" style={{ marginBottom: 10 }}>
              <h2>Pre-trip check · {v.regNo} · {shift}</h2>
              <button type="button" className="btn sm" onClick={() => setPtItems(Object.fromEntries(PT_ITEMS.map((i) => [i.key, "ok"])))}>
                Mark all OK
              </button>
            </div>
            <p className="sub" style={{ marginBottom: 12 }}>
              Items marked <b>CRITICAL</b> must pass — if one fails, the trip is blocked and the transport manager is alerted.
            </p>
            <form onSubmit={submitPreTrip} style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "grid", gap: 6, maxHeight: "50vh", overflowY: "auto" }}>
                {PT_ITEMS.map((it) => {
                  const val = ptItems[it.key];
                  return (
                    <div key={it.key} className={`pt-row ${val === "fail" ? "bad" : ""}`}>
                      <span>
                        {it.label}
                        {it.critical && <span className="crit">critical</span>}
                      </span>
                      <div className="seg">
                        <button type="button" aria-pressed={val === "ok"} onClick={() => setPtItems({ ...ptItems, [it.key]: "ok" })}>
                          ✓ OK
                        </button>
                        <button type="button" aria-pressed={val === "fail"} onClick={() => setPtItems({ ...ptItems, [it.key]: "fail" })}>
                          ✗ Problem
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <input type="text" placeholder="Notes (e.g. left indicator dim)" value={ptNote} onChange={(e) => setPtNote(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setPtOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Submit check</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SOS Confirmation Modal */}
      {sosOpen && (
        <div className="modal-bg" onClick={() => setSosOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ color: "var(--bad)", marginBottom: 8 }}>Send Emergency SOS?</h2>
            <p>This immediately alerts the GTS control room and school admin with your bus, route, and GPS location. For police/ambulance also dial <b>112</b>.</p>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 14 }}>
              <button type="button" className="btn" onClick={() => setSosOpen(false)}>Cancel</button>
              <button type="button" className="btn sos" onClick={() => sendSos(trip?.id)}>Send SOS now</button>
            </div>
          </div>
        </div>
      )}

      {/* Fuel Modal */}
      {fuelOpen && (
        <div className="modal-bg" onClick={() => setFuelOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Log Diesel Fill · {v?.regNo}</h2>
            <form onSubmit={submitFuel} style={{ display: "grid", gap: 10 }}>
              <input type="number" placeholder="Litres" value={fuelLitres} onChange={(e) => setFuelLitres(e.target.value)} required />
              <input type="number" placeholder="Total Amount (₹)" value={fuelAmount} onChange={(e) => setFuelAmount(e.target.value)} required />
              <input type="number" placeholder="Odometer reading (km)" value={fuelOdo} onChange={(e) => setFuelOdo(e.target.value)} required />
              <input type="text" placeholder="Bunk / coupon no." value={fuelNote} onChange={(e) => setFuelNote(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setFuelOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Save fill</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Bus Problem Modal */}
      {jobOpen && (
        <div className="modal-bg" onClick={() => setJobOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Report Bus Problem · {v?.regNo}</h2>
            <form onSubmit={submitJob} style={{ display: "grid", gap: 10 }}>
              <select value={jobType} onChange={(e) => setJobType(e.target.value)}>
                <option value="Brakes">Brakes</option>
                <option value="Tyres">Tyres</option>
                <option value="Doors / emergency exit">Doors / emergency exit</option>
                <option value="CCTV / GPS">CCTV / GPS</option>
                <option value="Electrical / lights">Electrical / lights</option>
                <option value="Other">Other</option>
              </select>
              <textarea rows={3} placeholder="Describe the problem…" value={jobDesc} onChange={(e) => setJobDesc(e.target.value)} required />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setJobOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Submit problem</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50, boxShadow: "var(--sh-2)" }}>
          {toast}
        </div>
      )}
    </div>
  );
}
