"use client";
import { useEffect, useState } from "react";
import { DRIVER_DOCUMENT_TYPES, DRIVER_DOCUMENT_LIMIT, type DriverDocument, type DriverDocumentKind } from "@/lib/driver-documents";

export type DriverDocumentFiles = Partial<Record<DriverDocumentKind, File>>;

export function DriverDocumentInput({ kind, driverId, documents, files, onChange, disabled, label = DRIVER_DOCUMENT_TYPES[kind] }: {
  kind: DriverDocumentKind;
  label?: string;
  driverId?: string;
  documents: DriverDocument[];
  files: DriverDocumentFiles;
  onChange: (files: DriverDocumentFiles) => void;
  disabled: boolean;
}) {
  const [error, setError] = useState("");
  return <div className="admin-field">
    <label>
      {label}
      <input type="file" disabled={disabled} accept={kind === "profile" ? ".jpg,.jpeg,.png" : ".pdf,.jpg,.jpeg,.png"} onChange={event => {
        const file = event.target.files?.[0];
        const next = { ...files };
        if (file && (file.size > DRIVER_DOCUMENT_LIMIT || !file.size)) {
          setError("Choose a non-empty file up to 5 MB.");
          event.target.value = "";
          delete next[kind];
        } else {
          setError("");
          if (file) next[kind] = file; else delete next[kind];
        }
        onChange(next);
      }} />
    </label>
    {documents.filter(document => document.kind === kind).map(document =>
      <a key={document.id} href={`/api/driver-documents/${driverId}?document=${document.id}`}>{document.name}</a>
    )}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export async function uploadDriverDocuments(driverId: string, files: DriverDocumentFiles) {
  if (!Object.keys(files).length) return;
  const body = new FormData();
  for (const [kind, file] of Object.entries(files)) {
    if (file) body.append(kind, file);
  }
  const res = await fetch(`/api/driver-documents/${driverId}`, { method: "POST", body });
  const data = await res.json();
  if (!res.ok) throw new Error(`Driver saved, but documents were not uploaded: ${data.error || "Please try again."}`);
}

export function DriverDocumentsFields({ driverId, files, onChange, disabled }: {
  driverId?: string;
  files: DriverDocumentFiles;
  onChange: (files: DriverDocumentFiles) => void;
  disabled: boolean;
}) {
  const [documents, setDocuments] = useState<DriverDocument[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!driverId) { setDocuments([]); return; }
    const controller = new AbortController();
    fetch(`/api/driver-documents/${driverId}`, { signal: controller.signal, cache: "no-store" })
      .then(async res => { const data = await res.json(); if (!res.ok) throw Error(data.error || "Unable to load documents."); setDocuments(data.documents || []); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [driverId]);
  return <fieldset className="full admin-form-grid" disabled={disabled}>
    <legend>Driver Documents</legend>
    <small className="full">Optional. PDF, JPG or PNG; maximum 5 MB per file.</small>
    {(["licence", "identity", "police", "medical"] as const).map(kind =>
      <DriverDocumentInput key={kind} kind={kind} driverId={driverId} documents={documents}
        files={files} onChange={onChange} disabled={disabled} />
    )}
    {error && <p className="full" role="alert" style={{ color: "#b42318" }}>{error}</p>}
  </fieldset>;
}
