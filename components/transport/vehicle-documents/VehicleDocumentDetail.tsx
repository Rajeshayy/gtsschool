"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  documentKinds, documentTypes, expiryBadge, linkedExpiryField, vehicleColumns, VEHICLE_DOCUMENT_API, VEHICLE_DOCUMENT_PATH,
  type Decision, type VehicleDocumentEvent, type VehicleDocumentKind, type VehicleDocumentRow,
} from "@/lib/transport/vehicle-documents";
import { documentAccept, uploadDocument, VehicleProfileForm, vehicleRequest, type VehicleDriverOption } from "./VehicleProfileForm";
import { statusBadge, valueDisplay } from "./VehicleDocumentsDirectory";
import styles from "./vehicle-documents.module.css";

type DocumentView = VehicleDocumentRow["documents"][number];
type Detail = { vehicle: VehicleDocumentRow; drivers: VehicleDriverOption[]; history: VehicleDocumentEvent[]; canReview: boolean };
const vehicleInfo = ["regNo", "type", "compliance", "offices", "inductionDate", "duration", "documentCount",
  "comments", "approval", "fuelType", "ownership", "approvedBy", "approvedAt", "createdBy", "createdAt",
  "updatedBy", "updatedAt", "contractName", "challan"];
const sectionFields: Partial<Record<VehicleDocumentKind, string[]>> = {
  registration: ["manufacturingDate", "registrationDate", "age"], permit: ["permitType"],
  ehs: ["ehs"], driver: ["driverName", "driverPhone", "driverCompliance"], other: ["otherDocuments"],
};

function fields(vehicle: VehicleDocumentRow, keys: readonly string[]) {
  return <dl className={styles.details}>
    {vehicleColumns.filter(([key]) => keys.includes(key)).map(([key, label]) => (
      <div key={key}><dt>{label}</dt><dd>{valueDisplay(vehicle[key])}</dd></div>
    ))}
  </dl>;
}

function filePath(vehicleId: string, documentId: string) {
  return `${VEHICLE_DOCUMENT_API}/${encodeURIComponent(vehicleId)}/files/${encodeURIComponent(documentId)}`;
}

function DocumentUpload({ kind, vehicleId, existing, defaultExpiry, onChanged }: {
  kind: VehicleDocumentKind; vehicleId: string; existing?: DocumentView; defaultExpiry?: string; onChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [expiryDate, setExpiryDate] = useState(defaultExpiry ?? "");
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const label = documentKinds[kind].label;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setSaving(true);
    setError("");
    try {
      await uploadDocument(vehicleId, kind, { file, expiryDate }, existing?.id);
      setOpen(false);
      setFile(undefined);
      await onChanged();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to upload the document.");
    } finally { setSaving(false); }
  }

  if (!open) return <button type="button" className="btn sm" onClick={() => { setOpen(true); setError(""); setExpiryDate(defaultExpiry ?? ""); }}>
    {existing ? "Replace" : kind === "other" ? "Upload Other Document" : `Upload ${label}`}
  </button>;
  return (
    <form className="stack" onSubmit={submit} style={{ marginTop: 10 }}>
      <div className={styles.filters}>
        <label>{label}<input required disabled={saving} type="file" accept={documentAccept} onChange={event => setFile(event.target.files?.[0])} /></label>
        <label>Expiry Date<input required disabled={saving} type="date" value={expiryDate} onChange={event => setExpiryDate(event.target.value)} /></label>
      </div>
      {error && <div className={styles.error} role="alert">{error}</div>}
      <div className={`row ${styles.toolbar}`}>
        <button className="btn sm pri" disabled={saving}>{saving ? "Uploading…" : existing ? "Save Replacement" : "Upload Document"}</button>
        <button className="btn sm" type="button" disabled={saving} onClick={() => { setOpen(false); setFile(undefined); }}>Cancel</button>
      </div>
    </form>
  );
}

function DocumentCard({ document, canReview, onChanged }: {
  document: DocumentView; canReview: boolean; onChanged: () => Promise<void>;
}) {
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const path = filePath(document.vehicleId, document.id);
  const approval = document.decision?.status ?? "Pending";

  async function review(decision: Decision) {
    setError("");
    if (decision === "Rejected" && !comment.trim()) { setError("Enter a rejection comment."); return; }
    setSaving(true);
    try {
      await vehicleRequest(path, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, comment }) });
      await onChanged();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to review the document.");
    } finally { setSaving(false); }
  }

  return (
    <article className={`stack ${styles.document}`}>
      <div className={`row ${styles.toolbar}`}>
        <strong className={styles.documentName}>{document.name}</strong>
        <span className={`chip ${expiryBadge[document.expiryStatus]}`}>{document.expiryStatus}</span>
        <span className={`chip ${statusBadge(approval)}`}>{approval}</span>
      </div>
      <dl className={styles.details}>
        <div><dt>Expiry Date</dt><dd>{document.expiryDate}</dd></div>
        <div><dt>Upload Date</dt><dd>{formatTime(document.uploadedAt)}</dd></div>
        <div><dt>Uploaded By</dt><dd>{document.uploadedBy}</dd></div>
        {document.decision && <>
          <div><dt>Reviewed By</dt><dd>{document.decision.by}</dd></div>
          <div><dt>Reviewed Time</dt><dd>{formatTime(document.decision.at)}</dd></div>
          {document.decision.comment && <div><dt>Review Comment</dt><dd>{document.decision.comment}</dd></div>}
        </>}
      </dl>
      <div className={`row ${styles.toolbar}`}>
        <a className="btn sm" href={path} target="_blank" rel="noopener noreferrer" aria-label={`View ${document.name}`}>View</a>
        <a className="btn sm" href={`${path}?download=1`} download aria-label={`Download ${document.name}`}>Download</a>
      </div>
      <DocumentUpload kind={document.kind} vehicleId={document.vehicleId} existing={document} defaultExpiry={document.expiryDate} onChanged={onChanged} />
      {canReview && !document.decision && (
        <div className="stack">
          <label className={styles.field}>Review Comment
            <textarea value={comment} rows={2} maxLength={2000} onChange={event => setComment(event.target.value)} placeholder="Required when rejecting" />
          </label>
          <div className={`row ${styles.toolbar}`}>
            <button type="button" className="btn sm pri" disabled={saving} onClick={() => void review("Approved")}>Approve</button>
            <button type="button" className="btn sm danger" disabled={saving} onClick={() => void review("Rejected")}>Reject</button>
          </div>
          {error && <div className={styles.error} role="alert">{error}</div>}
        </div>
      )}
    </article>
  );
}

function formatTime(value: string) {
  return new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
}

function History({ title, anchor, events }: { title: string; anchor: string; events: VehicleDocumentEvent[] }) {
  return (
    <section className="panel" id={anchor}>
      <h2>{title}</h2>
      {events.length ? (
        <div className="admin-table-wrap">
          <table>
            <thead><tr><th>Action</th><th>By</th><th>Time (IST)</th><th>Details</th><th>Document</th></tr></thead>
            <tbody>{events.map(event => (
              <tr key={event.id}>
                <td>{event.action}</td><td>{event.actor}</td><td>{formatTime(event.at)}</td><td>{event.description}</td>
                <td>{event.documentId ? <a href={filePath(event.vehicleId, event.documentId)} target="_blank" rel="noopener noreferrer">View version</a> : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="muted">No entries yet.</p>}
    </section>
  );
}

export function VehicleDocumentDetail({ vehicleId }: { vehicleId: string }) {
  const router = useRouter();
  const isNew = vehicleId === "new";
  const [detail, setDetail] = useState<Detail>();
  const [drivers, setDrivers] = useState<VehicleDriverOption[]>();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      if (isNew) {
        const data = await vehicleRequest<{ drivers: VehicleDriverOption[] }>(VEHICLE_DOCUMENT_API, { signal });
        if (!signal?.aborted) setDrivers(data.drivers);
      } else {
        const data = await vehicleRequest<Detail>(`${VEHICLE_DOCUMENT_API}/${encodeURIComponent(vehicleId)}`, { signal });
        if (!signal?.aborted) setDetail(data);
      }
      if (!signal?.aborted) setError("");
    } catch (error) {
      if (!signal?.aborted) setError(error instanceof Error ? error.message : "Unable to load the vehicle.");
    }
  }, [isNew, vehicleId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const interval = window.setInterval(() => { if (!isNew) void load(controller.signal); }, 5 * 60_000);
    return () => { controller.abort(); window.clearInterval(interval); };
  }, [isNew, load]);

  const vehicle = detail?.vehicle;
  const onChanged = () => load();
  const vehiclePath = (id: string) => `${VEHICLE_DOCUMENT_PATH}/${encodeURIComponent(id)}`;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <header className="portal-highlight row between">
        <div><Link href={VEHICLE_DOCUMENT_PATH}>← Vehicle Documents</Link><h1>{isNew ? "Add Vehicle" : vehicle?.regNo ?? "Vehicle Details"}</h1></div>
        {vehicle && !editing && <button className="btn pri" type="button" onClick={() => setEditing(true)}>Edit Vehicle</button>}
      </header>
      {error && <div className={`panel ${styles.error}`} role="alert">{error} <button className="btn sm" onClick={() => void load()}>Retry</button></div>}
      {!error && !vehicle && !drivers && <p role="status">Loading vehicle details…</p>}
      {isNew && drivers && <VehicleProfileForm drivers={drivers} onSaved={id => router.replace(vehiclePath(id))}
        onCancel={savedId => router.replace(savedId ? vehiclePath(savedId) : VEHICLE_DOCUMENT_PATH)} />}
      {detail && vehicle && <>
        {editing && <VehicleProfileForm vehicle={vehicle} drivers={detail.drivers} onCancel={() => setEditing(false)}
          onSaved={() => { setEditing(false); void load(); }} />}
        <nav className={`panel ${styles.sections}`} aria-label="Vehicle profile sections">
          <a className="btn sm" href="#vehicle-information">Vehicle Information</a>
          {documentTypes.map(kind => <a key={kind} className="btn sm" href={`#section-${kind}`}>{documentKinds[kind].section}</a>)}
          <a className="btn sm" href="#approval-history">Approval History</a>
          <a className="btn sm" href="#audit-history">Audit History</a>
        </nav>
        <section className="panel" id="vehicle-information"><h2>Vehicle Information</h2>{fields(vehicle, vehicleInfo)}</section>
        {documentTypes.map(kind => {
          const documents = vehicle.documents.filter(document => document.kind === kind);
          const field = linkedExpiryField(kind);
          const keys = [...(sectionFields[kind] ?? []), ...(field ? [field] : [])];
          return (
            <section className="panel" id={`section-${kind}`} key={kind}>
              <div className="row between"><h2>{documentKinds[kind].section}</h2>
                {!documents.length && <span className="chip">Not Uploaded</span>}
              </div>
              {keys.length > 0 && fields(vehicle, keys)}
              {documents.map(document => <DocumentCard document={document} key={document.id} canReview={detail.canReview} onChanged={onChanged} />)}
              {(!documents.length || kind === "other") && <DocumentUpload kind={kind} vehicleId={vehicle.id} defaultExpiry={field ? vehicle[field] : undefined} onChanged={onChanged} />}
            </section>
          );
        })}
        <History title="Approval History" anchor="approval-history" events={detail.history.filter(event => event.action === "Approved" || event.action === "Rejected")} />
        <History title="Audit History" anchor="audit-history" events={detail.history} />
      </>}
    </div>
  );
}
