"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  REPAIR_COMPLAINTS_API,
  REPAIR_LIMITS,
  REPAIR_STATUSES,
  type RepairComplaint,
} from "@/lib/transport/repair-complaints";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

async function request(method: "GET" | "POST" | "PATCH", body?: object, signal?: AbortSignal) {
  const response = await fetch(REPAIR_COMPLAINTS_API, {
    method,
    cache: "no-store",
    signal,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to process the repair complaint.");
  return data as { complaints: RepairComplaint[]; complaint: RepairComplaint };
}

export function RepairComplaints({ canSubmit = false, canUpdate = false }: { canSubmit?: boolean; canUpdate?: boolean }) {
  const [complaints, setComplaints] = useState<RepairComplaint[]>([]);
  const [filter, setFilter] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    request("GET", undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setComplaints(data.complaints); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  async function save(event: FormEvent<HTMLFormElement>, complaint?: RepairComplaint) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setSaving(true);
    setSaveError("");
    setNotice("");
    try {
      const result = await request(
        complaint ? "PATCH" : "POST",
        complaint ? { ...fields, id: complaint.id, revision: complaint.updates.length } : fields,
      );
      setComplaints(items => complaint
        ? items.map(item => item.id === complaint.id ? result.complaint : item)
        : [result.complaint, ...items]);
      form.reset();
      setNotice(complaint ? "Repair update saved." : "Repair complaint submitted.");
      setFilter("");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Unable to save the repair complaint.");
    } finally {
      setSaving(false);
    }
  }

  const visible = complaints.filter(complaint => !filter || complaint.status === filter);

  return <section id="repair-complaints" className="stack" aria-labelledby="repair-complaints-title">
    <div className="between" style={{ flexWrap: "wrap", gap: 12 }}>
      <h1 id="repair-complaints-title">Vehicle Repair Complaints</h1>
      <button className="btn sm" type="button" disabled={loading || saving} onClick={() => setRefresh(value => value + 1)}>Refresh complaints</button>
    </div>
    {canSubmit && <form className="panel stack" onSubmit={saveEvent => void save(saveEvent)}>
      <h3>Report a vehicle issue</h3>
      <label>Vehicle registration or fleet number
        <input className="input" name="vehicle" required maxLength={REPAIR_LIMITS.vehicle} />
      </label>
      <label>Describe the issue
        <textarea className="input" name="description" required maxLength={REPAIR_LIMITS.description} rows={4} />
      </label>
      <div><button className="btn pri" disabled={loading || saving}>Submit complaint</button></div>
    </form>}
    {saveError && <p role="alert">{saveError}</p>}
    {notice && <p role="status">{notice}</p>}
    {loadError && <p role="alert">{loadError}</p>}
    {!loadError && <div className="stack" aria-busy={loading}>
      <label>Status filter
        <select className="input" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All statuses</option>
          {REPAIR_STATUSES.map(status => <option key={status}>{status}</option>)}
        </select>
      </label>
      {loading && <p>Loading repair complaints…</p>}
      {!loading && !visible.length && <p className="muted">No repair complaints match this view.</p>}
      {visible.map(complaint => <article className="panel stack" key={complaint.id} style={{ overflowWrap: "anywhere" }}>
        <div className="between" style={{ flexWrap: "wrap", gap: 8 }}>
          <h3 style={{ margin: 0 }}>{complaint.vehicle}</h3>
          <span className="chip">{complaint.status}</span>
        </div>
        <span className="muted">{complaint.driverName} · <time dateTime={complaint.createdAt}>{dateFormat.format(new Date(complaint.createdAt))}</time></span>
        <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{complaint.description}</p>
        <details>
          <summary>Update history ({complaint.updates.length})</summary>
          {complaint.updates.length ? <ol>
            {complaint.updates.map((update, index) => <li key={`${update.updatedAt}-${index}`}>
              <strong>{update.status}</strong> · {update.updatedBy} · <time dateTime={update.updatedAt}>{dateFormat.format(new Date(update.updatedAt))}</time>
              {update.note && <p style={{ whiteSpace: "pre-wrap" }}>{update.note}</p>}
            </li>)}
          </ol> : <p className="muted">No updates yet.</p>}
        </details>
        {canUpdate && <form className="stack" key={complaint.updates.length} onSubmit={event => void save(event, complaint)}>
          <label>Complaint status
            <select className="input" name="status" defaultValue={complaint.status}>
              {REPAIR_STATUSES.map(status => <option key={status}>{status}</option>)}
            </select>
          </label>
          <label>Update note (optional)
            <textarea className="input" name="note" maxLength={REPAIR_LIMITS.note} rows={2} />
          </label>
          <div><button className="btn sm" disabled={loading || saving}>Save update</button></div>
        </form>}
      </article>)}
    </div>}
  </section>;
}
