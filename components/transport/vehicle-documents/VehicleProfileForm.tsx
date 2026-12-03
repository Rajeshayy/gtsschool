"use client";

import { useState, type FormEvent } from "react";
import {
  documentKinds, documentTypes, linkedExpiryField, profileDateFields, profileFields,
  vehicleColumns, vehicleExpiryFields, yearsSince, VEHICLE_DOCUMENT_API, VEHICLE_OWNERSHIPS, VEHICLE_TYPES,
  type ProfileField, type VehicleDocumentForm, type VehicleDocumentKind, type VehicleDocumentRow, type VehicleExpiryField,
} from "@/lib/transport/vehicle-documents";
import styles from "./vehicle-documents.module.css";

export type VehicleDriverOption = { id: string; name: string; phone: string };
export const documentAccept = ".pdf,.jpg,.jpeg,.png";
type Upload = { file: File; expiryDate: string };

export async function vehicleRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The vehicle document request failed.");
  return data;
}

export function uploadDocument(vehicleId: string, kind: VehicleDocumentKind, upload: Upload, replaceId?: string) {
  const body = new FormData();
  body.set("kind", kind);
  body.set("file", upload.file);
  body.set("expiryDate", upload.expiryDate);
  if (replaceId) body.set("replaceId", replaceId);
  return vehicleRequest(`${VEHICLE_DOCUMENT_API}/${encodeURIComponent(vehicleId)}`, { method: "POST", body });
}

export function VehicleProfileForm({ vehicle, drivers, onSaved, onCancel }: {
  vehicle?: VehicleDocumentRow;
  drivers: VehicleDriverOption[];
  onSaved: (id: string) => void;
  onCancel: (savedId?: string) => void;
}) {
  const [form, setForm] = useState<VehicleDocumentForm>(() => vehicle ? {
    regNo: vehicle.regNo, type: vehicle.type, ownership: vehicle.ownership, driverId: vehicle.driverId,
    ...Object.fromEntries(Object.keys(profileFields).map(key => [key, vehicle[key as ProfileField]])),
    ...Object.fromEntries(Object.keys(vehicleExpiryFields).map(key => [key, vehicle[key as VehicleExpiryField]])),
  } : { regNo: "", type: "Bus", ownership: "Owned", driverId: null });
  const [drafts, setDrafts] = useState<Partial<Record<VehicleDocumentKind, { file?: File; expiryDate?: string }>>>({});
  const [savedId, setSavedId] = useState(vehicle?.id);
  const [uploadedKinds, setUploadedKinds] = useState<VehicleDocumentKind[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const driver = drivers.find(option => option.id === form.driverId);
  function setValue(key: keyof VehicleDocumentForm, value: string | null) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const profile = { ...form, ...values };
    setSaving(true);
    setError("");
    try {
      const uploads = documentTypes.flatMap(kind => {
        const draft = drafts[kind];
        const field = linkedExpiryField(kind);
        const expiryDate = draft?.expiryDate ?? (field ? String(profile[field] ?? "") : undefined);
        if (!draft?.file) return [];
        if (!expiryDate) throw new Error(`Enter an expiry date for ${documentKinds[kind].label}.`);
        return [{ kind, file: draft.file, expiryDate }];
      });
      const { vehicle: saved } = await vehicleRequest<{ vehicle: VehicleDocumentRow }>(
        savedId ? `${VEHICLE_DOCUMENT_API}/${encodeURIComponent(savedId)}` : VEHICLE_DOCUMENT_API,
        { method: savedId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) },
      );
      setSavedId(saved.id);
      for (const { kind, file, expiryDate } of uploads) {
        try {
          await uploadDocument(saved.id, kind, { file, expiryDate });
        } catch (error) {
          throw new Error(`Vehicle saved. ${documentKinds[kind].label} could not be uploaded. ${error instanceof Error ? error.message : ""}`);
        }
        setDrafts(current => ({ ...current, [kind]: undefined }));
        setUploadedKinds(current => [...current, kind]);
      }
      onSaved(saved.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to save the vehicle.");
    } finally { setSaving(false); }
  }

  const derived = {
    age: yearsSince(form.manufacturingDate), duration: yearsSince(form.inductionDate),
    driverPhone: driver?.phone, compliance: vehicle?.compliance ?? "Incomplete",
    approval: vehicle?.approval ?? "Not Submitted", driverCompliance: vehicle?.driverId === form.driverId ? vehicle?.driverCompliance : undefined,
    documentCount: vehicle?.documentCount ?? 0, otherDocuments: vehicle?.otherDocuments,
    approvedBy: vehicle?.approvedBy, approvedAt: vehicle?.approvedAt, createdBy: vehicle?.createdBy,
    createdAt: vehicle?.createdAt, updatedBy: vehicle?.updatedBy, updatedAt: vehicle?.updatedAt,
  };

  return (
    <form className="panel stack" onSubmit={save}>
      <h2>{vehicle ? "Edit Vehicle" : "Add Vehicle"}</h2>
      <fieldset className="admin-form-grid" disabled={saving} style={{ border: 0, padding: 0, minWidth: 0 }}>
        {vehicleColumns.map(([key, label]) => {
          let input;
          if (key === "regNo") {
            input = <input name={key} required maxLength={40} defaultValue={form.regNo} />;
          } else if (key === "type" || key === "ownership") {
            input = <select name={key} aria-label={label} defaultValue={form[key]}>
              {(key === "type" ? VEHICLE_TYPES : VEHICLE_OWNERSHIPS).map(option => <option key={option}>{option}</option>)}
            </select>;
          } else if (key === "driverName") {
            input = <select name="driverId" aria-label={label} value={form.driverId ?? ""} onChange={event => setValue("driverId", event.target.value || null)}>
              <option value="">Unassigned</option>
              {drivers.map(option => <option value={option.id} key={option.id}>{option.name}{option.phone ? ` · ${option.phone}` : ""}</option>)}
            </select>;
          } else if (Object.hasOwn(profileFields, key) || Object.hasOwn(vehicleExpiryFields, key)) {
            const field = key as ProfileField | VehicleExpiryField;
            const isDateInput = profileDateFields.some(item => item === field) || Object.hasOwn(vehicleExpiryFields, field);
            const linkedDocument = vehicle?.documents.some(document => linkedExpiryField(document.kind) === field);
            input = field === "comments" || field === "challan"
              ? <textarea name={field} rows={3} maxLength={2000} defaultValue={form[field] ?? ""} />
              : <input name={field} type={isDateInput ? "date" : "text"} maxLength={isDateInput ? undefined : 120}
                readOnly={linkedDocument} defaultValue={form[field] ?? ""}
                onChange={isDateInput ? event => setValue(field, event.target.value) : undefined} />;
          } else {
            input = <input readOnly value={derived[key as keyof typeof derived] ?? ""} placeholder="—" />;
          }
          return <label className={styles.field} key={key}>{label}{input}</label>;
        })}
      </fieldset>
      {!vehicle && (
        <fieldset className="admin-form-grid" disabled={saving} style={{ border: 0, padding: 0, minWidth: 0 }}>
          <legend><strong>Document uploads</strong></legend>
          <p className="muted full">Optional. PDF, JPG, JPEG or PNG, up to 5 MB each. Enter an expiry date for every file.</p>
          {documentTypes.map(kind => {
            const selected = drafts[kind];
            const field = linkedExpiryField(kind);
            const fileLabel = documentKinds[kind].label;
            if (uploadedKinds.includes(kind)) return <p key={kind}><strong>{fileLabel}</strong> · Uploaded</p>;
            return (
              <div className={styles.document} key={kind}>
                <label className={styles.field}>{fileLabel}
                  <input type="file" accept={documentAccept} onChange={event => {
                    const file = event.target.files?.[0];
                    setDrafts(current => ({ ...current, [kind]: { ...current[kind], file } }));
                  }} />
                </label>
                <label className={styles.field}>{fileLabel} Expiry Date
                  <input type="date" required={Boolean(selected?.file)} value={selected?.expiryDate ?? (field ? form[field] : "") ?? ""}
                    onChange={event => {
                      const expiryDate = event.target.value;
                      setDrafts(current => ({ ...current, [kind]: { ...current[kind], expiryDate } }));
                    }} />
                </label>
              </div>
            );
          })}
        </fieldset>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={`row ${styles.toolbar}`}>
        <button className="btn pri" disabled={saving}>{saving ? "Saving…" : "Save Vehicle"}</button>
        <button className="btn" type="button" disabled={saving} onClick={() => onCancel(savedId)}>Cancel</button>
      </div>
    </form>
  );
}
