"use client";

import { useEffect, useState } from "react";
import { FLEET_TRACKING_API, TRACKING_REFRESH_MS, type FleetBus } from "@/lib/transport/live-tracking";
import { FleetMap } from "./FleetMap";
import styles from "./live-tracking.module.css";

const time = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" });
const gpsLabel = (bus: FleetBus) => bus.hasLiveGps ? "Live GPS" : bus.lastLocation ? "Last known" : "No GPS fix";

export function LiveTracking() {
  const [buses, setBuses] = useState<FleetBus[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let pending: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      if (document.visibilityState !== "visible" || pending) return;
      clearTimeout(timer);
      const controller = new AbortController();
      pending = controller;
      try {
        const response = await fetch(FLEET_TRACKING_API, { cache: "no-store", signal: controller.signal });
        if (response.status === 401 || response.status === 403) {
          setBuses([]);
          setSelectedId(null);
          setCheckedAt(null);
          setError("Tracking access has ended. Sign in again to reconnect.");
          controller.abort();
          return;
        }
        if (!response.ok) throw new Error();
        const data: { buses: FleetBus[]; mapRoutes: FleetBus[] } = await response.json();
        if (controller.signal.aborted) return;
        setBuses(data.mapRoutes);
        setSelectedId(id => data.mapRoutes.some(bus => bus.id === id) ? id : null);
        setCheckedAt(new Date());
        setError("");
      } catch {
        if (!controller.signal.aborted) setError("Unable to load routes and GPS updates. Retrying automatically.");
      } finally {
        pending = undefined;
        if (!controller.signal.aborted) timer = setTimeout(load, TRACKING_REFRESH_MS);
      }
    }
    void load();
    document.addEventListener("visibilitychange", load);
    return () => {
      pending?.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [refresh]);

  const visibleBuses = error ? buses.map(bus => ({ ...bus, hasLiveGps: false })) : buses;
  const selected = visibleBuses.find(bus => bus.id === selectedId) ?? null;
  const liveCount = visibleBuses.filter(bus => bus.hasLiveGps).length;

  return <section className={styles.page} aria-labelledby="fleet-tracking-title">
    <header className={styles.header}>
      <div><h1 id="fleet-tracking-title">Live Fleet Map</h1><p>Select a bus or route to inspect stops and its latest GPS activity.</p></div>
      <button className="btn sm" type="button" onClick={() => setRefresh(value => value + 1)}>Refresh</button>
    </header>
    {error && <p className={styles.error} role="alert">{error}{checkedAt && " The map shows the last received data."}</p>}
    <div className={styles.workspace}>
      <div className={styles.mapCard}>
        <div className={styles.mapHeader}>
          <h2>{selected ? selected.routeName || selected.busNumber : "All buses"}</h2>
          <span>{liveCount} of {buses.filter(bus => !bus.unassigned).length} buses live</span>
        </div>
        {checkedAt && visibleBuses.every(bus => !bus.lastLocation && !bus.geometry?.length && bus.stops.length < 2) &&
          <p className={styles.empty}>Verified route paths and live bus positions are unavailable. Select a route to review its assignment and stops.</p>}
        <FleetMap buses={visibleBuses} selected={selected} select={setSelectedId} />
        <div className={styles.mapFooter}>
          <div className={styles.legend}>
            <span><i data-mark="live" />Live GPS</span>
            <span><i data-mark="last" />Last known</span>
            <span><i data-mark="planned" />Configured stop connections</span>
            {selected && <span><i data-mark="trail" />GPS trail</span>}
          </div>
          {checkedAt && <span>Updated {time.format(checkedAt)} IST</span>}
        </div>
      </div>
      <aside className={styles.fleet} aria-label="Fleet routes">
        <div className={styles.fleetHeader}>
          <h2>Fleet routes</h2>
          {selected && <button className="btn sm" type="button" onClick={() => setSelectedId(null)}>Show all</button>}
        </div>
        {!checkedAt && !error && <p className={styles.empty}>Loading routes and fleet…</p>}
        {checkedAt && !buses.length && <p className={styles.empty}>No buses are registered for this school.</p>}
        <ul className={styles.list}>{visibleBuses.map(bus => (
          <li key={bus.id}>
            <button type="button" aria-pressed={selectedId === bus.id} onClick={() => setSelectedId(bus.id)}>
              <span><strong>{bus.busNumber}</strong><small>{bus.routeName || "No route assigned"}</small></span>
              <span className={styles.badge} data-live={bus.hasLiveGps}>{gpsLabel(bus)}</span>
            </button>
          </li>
        ))}</ul>
      </aside>
    </div>
    {selected && <section className={styles.details} aria-labelledby="selected-bus-title">
      <h2 id="selected-bus-title">{selected.busNumber}{selected.regNo !== selected.busNumber && ` · ${selected.regNo}`}</h2>
      <dl>
        <div><dt>Driver</dt><dd>{selected.driverName || "Unassigned"}</dd></div>
        <div><dt>Trip status</dt><dd>{selected.currentTripStatus || selected.status}</dd></div>
        <div><dt>Latest GPS update</dt><dd>{selected.lastLocation ? <time dateTime={selected.lastLocation.at}>{time.format(new Date(selected.lastLocation.at))} IST</time> : "No location received"}</dd></div>
        {selected.lastLocation && <div><dt>Reported speed</dt><dd>{Math.round(selected.lastLocation.speed)} km/h</dd></div>}
      </dl>
      {selected.stops.length > 0 && <details><summary>Planned stops ({selected.stops.length})</summary>
        <ol>{selected.stops.map(stop => <li key={stop.id}>{stop.name}</li>)}</ol>
      </details>}
      {!!selected.unlocatedStops?.length && <p>Stops without verified map coordinates: {selected.unlocatedStops.join(", ")}</p>}
      {!!selected.points?.length && <details><summary>Pickup and drop-off locations ({selected.points.length})</summary>
        <ul>{selected.points.map(point => <li key={point}>{point}</li>)}</ul>
      </details>}
      {selected.routeId && !selected.geometry?.length && <p>Verified road geometry is unavailable. Any dashed line only connects configured stop coordinates.</p>}
      {selected.trail.length > 0 && <details><summary>Recent GPS updates ({selected.trail.length})</summary>
        <div className={styles.tableWrap}>
          <table>
            <thead><tr><th scope="col">Reported at (IST)</th><th scope="col">Coordinates</th><th scope="col">Speed</th><th scope="col">Heading</th><th scope="col">Source</th></tr></thead>
            <tbody>{[...selected.trail].reverse().map((point, index) => <tr key={`${point.at}-${index}`}>
              <td>{time.format(new Date(point.at))}</td><td>{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</td>
              <td>{Math.round(point.speed)} km/h</td><td>{Math.round(point.heading)}°</td><td>{point.source === "driver_app" ? "Driver app" : "GPS device"}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </details>}
    </section>}
  </section>;
}
