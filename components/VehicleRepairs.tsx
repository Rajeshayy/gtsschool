"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  MAX_REPAIR_BILLS, VEHICLE_REPAIR_NAME_LIMIT, VEHICLE_REPAIR_NOTES_LIMIT, VEHICLE_REPAIR_PARTS, VEHICLE_REPAIRS_API,
  type VehicleRepair,
} from "@/lib/transport/vehicle-repairs";
import styles from "./VehicleRepairs.module.css";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});

export function VehicleRepairs() {
  const [repairs, setRepairs] = useState<VehicleRepair[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveMessage, setSaveMessage] = useState<{ text: string; error?: boolean }>();
  const [parts, setParts] = useState<(typeof VEHICLE_REPAIR_PARTS)[number][]>([]);
  const [partsOpen, setPartsOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    async function load() {
      try {
        const response = await fetch(VEHICLE_REPAIRS_API, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw Error(data.error || "Unable to load repairs.");
        if (!controller.signal.aborted) setRepairs(data.repairs);
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Unable to load repairs.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (!fields.getAll("parts").length) {
      setSaveMessage({ text: "Select at least one damaged part.", error: true });
      return;
    }
    if (fields.getAll("bills").length > MAX_REPAIR_BILLS) {
      setSaveMessage({ text: "Select up to three bills.", error: true });
      return;
    }
    setSaving(true);
    setSaveMessage(undefined);
    try {
      const response = await fetch(VEHICLE_REPAIRS_API, { method: "POST", body: fields });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Unable to save the repair.");
      form.reset();
      setParts([]);
      setPartsOpen(false);
      setSaveMessage({ text: "Vehicle repair saved." });
      setRevision(value => value + 1);
    } catch (error) {
      setSaveMessage({ text: error instanceof Error ? error.message : "Unable to save the repair.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return <div className={styles.page}>
    <header className={styles.heading}><h1>Vehicle Repair</h1></header>
    <form className={styles.form} onSubmit={event => void save(event)}>
      <h2>Record a repair</h2>
      <div className={styles.busFields}>
        <label>Bus Name<input name="busName" required maxLength={VEHICLE_REPAIR_NAME_LIMIT} /></label>
        <label>Bus Number<input name="busNumber" required maxLength={VEHICLE_REPAIR_NAME_LIMIT} /></label>
        <label>Driver Name<input name="driverName" required maxLength={VEHICLE_REPAIR_NAME_LIMIT} /></label>
      </div>
      <div className={styles.field}>
        <span id="repair-parts-label">Damaged Parts</span>
        <details className={styles.dropdown} open={partsOpen}
          onToggle={event => setPartsOpen(event.currentTarget.open)}
          onKeyDown={event => {
            if (event.key === "Escape" && partsOpen) {
              setPartsOpen(false);
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}>
          <summary aria-labelledby="repair-parts-label repair-parts-summary">
            <span id="repair-parts-summary">{parts.length ? `${parts.length} selected` : "Select damaged parts"}</span>
          </summary>
          <fieldset className={styles.options} aria-labelledby="repair-parts-label">
            {VEHICLE_REPAIR_PARTS.map(part => <label key={part}>
              <input type="checkbox" name="parts" value={part} checked={parts.includes(part)}
                onChange={event => {
                  const checked = event.target.checked;
                  setParts(current => checked ? [...current, part] : current.filter(item => item !== part));
                }} />
              {part}
            </label>)}
          </fieldset>
        </details>
        {parts.length > 0 && <div className={styles.tags}>{parts.map(part => <span key={part}>{part}</span>)}</div>}
      </div>
      {parts.includes("Battery") && <div className={styles.battery}>
        <label className={styles.field}><span>Battery Number <small className={styles.optional}>(optional)</small></span>
          <input name="batteryNumber" maxLength={VEHICLE_REPAIR_NAME_LIMIT} />
        </label>
      </div>}
      <label className={styles.field}><span>Notes <small className={styles.optional}>(optional)</small></span>
        <textarea name="notes" rows={3} maxLength={VEHICLE_REPAIR_NOTES_LIMIT} placeholder="Add repair details or observations" />
      </label>
      <div className={styles.upload}>
        <label className={styles.field}><span>Bills <small className={styles.optional}>(optional)</small></span>
          <input type="file" name="bills" multiple accept="application/pdf,image/jpeg,image/png" aria-describedby="repair-bill-limits" />
        </label>
        <p id="repair-bill-limits" className="muted">Up to three PDF, JPEG, or PNG files, 5 MB each.</p>
      </div>
      <div className={styles.actions}>
        <button type="submit" className="btn pri" disabled={saving || loading}>{saving ? "Saving…" : "Save repair"}</button>
        {saveMessage && <p className={saveMessage.error ? styles.error : styles.success} role={saveMessage.error ? "alert" : "status"}>{saveMessage.text}</p>}
      </div>
    </form>
    <section className={styles.records} aria-labelledby="saved-repairs" aria-busy={loading}>
      <div className={styles.recordHeader}>
        <h2 id="saved-repairs">Saved repairs</h2>
        <button className="btn sm" disabled={loading || saving} onClick={() => setRevision(value => value + 1)}>Refresh</button>
      </div>
      {loadError && <p role="alert">{loadError}</p>}
      {loading && <p>Loading repairs…</p>}
      {!loading && !loadError && !repairs.length && <p className={styles.empty}>No repairs recorded yet.</p>}
      {!loadError && repairs.map(repair => <article className={styles.record} key={repair.id}>
        <div className={styles.recordHeader}>
          <h3>{"busName" in repair ? repair.busName : repair.vehicle}</h3>
          {"busNumber" in repair && <span className={styles.busNumber}>{repair.busNumber}</span>}
        </div>
        <dl className={styles.recordDetails}>
          <div><dt>Driver</dt><dd>{repair.driverName}</dd></div>
          <div><dt>Damaged parts</dt><dd className={styles.tags}>{repair.parts.map(part => <span key={part}>{part}</span>)}</dd></div>
          {"batteryNumber" in repair && repair.batteryNumber && <div><dt>Battery Number</dt><dd>{repair.batteryNumber}</dd></div>}
          {"notes" in repair && repair.notes && <div><dt>Notes</dt><dd className={styles.notes}>{repair.notes}</dd></div>}
        </dl>
        <div className="muted">Recorded by {repair.createdBy} · <time dateTime={repair.createdAt}>{dateFormat.format(new Date(repair.createdAt))}</time></div>
        {repair.bills.length > 0 && <ul>{repair.bills.map(bill => <li key={bill.id}>
          <a href={`${VEHICLE_REPAIRS_API}?bill=${encodeURIComponent(bill.id)}`} download={bill.name}>{bill.name}</a>
        </li>)}</ul>}
      </article>)}
    </section>
  </div>;
}
