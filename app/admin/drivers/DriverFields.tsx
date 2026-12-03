"use client";

import { DriverDocumentInput, DriverDocumentsFields, type DriverDocumentFiles } from "@/components/admin/DriverDocumentsFields";
import { DriverStatusBadge, type ProfileValues } from "@/components/transport/DriverProfile";
import type { DriverDocument } from "@/lib/driver-documents";
import { driverProfileGroups } from "@/lib/driver-profile";
import styles from "@/components/transport/driver-profile.module.css";

const excluded = new Set([
  "vendor", "deactivationDate", "badgeNo", "badgeExpiry", "eyeTestExpiry",
  "trainingVerificationExpiry", "approvedOn", "createdBy", "createdAt", "updatedBy", "updatedAt",
]);
const labels: Record<string, string> = {
  licenceExpiry: "Driver License Expiry Date",
  backgroundExpiry: "BGV Expiry Date",
};
const virtualFields = [
  ["name", "Name"],
  ["phone", "Phone Number", "tel"],
  ["address", "Address", "textarea"],
  ["profileImage", "Profile Image Upload", "file"],
] as const;
const regularSections = Object.entries(driverProfileGroups)
  .map(([group, fields]) => [group === "Approval & Audit Details" ? "Approval Details" : group,
    fields.filter(([key]) => !excluded.has(key))] as const);

export function DriverFields({ virtual, values, driverId, documents, edit }: {
  virtual: boolean;
  values: ProfileValues;
  driverId?: string;
  documents: DriverDocument[];
  edit?: {
    files: DriverDocumentFiles;
    onFilesChange: (files: DriverDocumentFiles) => void;
    onChange: (key: string, value: string) => void;
    saving: boolean;
  };
}) {
  const sections = virtual ? [["Virtual Driver Information", virtualFields]] as const : regularSections;
  const photo = documents.filter(document => document.kind === "profile").at(-1);
  const lou = documents.filter(document => document.kind === "lou").at(-1);
  const attachments = documents.filter(document => document.kind !== "profile" && document.kind !== "lou");
  const documentUrl = (id: string) => `/api/driver-documents/${encodeURIComponent(driverId || "")}?document=${encodeURIComponent(id)}`;
  const fileProps = edit && { driverId, documents, files: edit.files, onChange: edit.onFilesChange, disabled: edit.saving };

  return <div className={`full ${styles.sections}`}>
    {sections.map(([group, fields]) => (
      <section className={styles.section} key={group}>
        <h4>{group}</h4>
        <div className={styles.grid}>
          {fields.map(([key, defaultLabel, kind]) => {
            const label = labels[key] || defaultLabel;
            const value = values[key] ?? "";
            const change = (next: string) => edit?.onChange(key, next);
            if (fileProps && (key === "profileImage" || key === "louDocument")) {
              return <DriverDocumentInput key={key} {...fileProps} label={label} kind={key === "profileImage" ? "profile" : "lou"} />;
            }
            return <div className={kind === "textarea" ? styles.wide : undefined} key={key}>
              {edit && kind !== "readonly" ? (
                <label className="admin-field">
                  {label}
                  {kind === "textarea" ? (
                    <textarea rows={3} value={value} onChange={e => change(e.target.value)} disabled={edit.saving} />
                  ) : (
                    <input type={kind || (key === "phone" ? "tel" : "text")} value={value} onChange={e => change(e.target.value)}
                      min={kind === "number" ? 0 : undefined} required={key === "name" || key === "phone"} disabled={edit.saving} />
                  )}
                </label>
              ) : (
                <dl style={{ margin: 0 }}>
                  <dt>{virtual && key === "profileImage" ? "Profile Image" : label}</dt>
                  <dd>
                    {key === "profileImage" && photo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className={styles.photo} src={documentUrl(photo.id)} alt={`Profile of ${values.name}`} />
                    ) : key === "louDocument" && lou ? (
                      <a href={documentUrl(lou.id)}>{lou.name}</a>
                    ) : key === "profileImageUpdatedAt" ? (
                      photo?.uploadedAt || "—"
                    ) : key.endsWith("Status") ? (
                      <DriverStatusBadge value={value} />
                    ) : value || "—"}
                  </dd>
                </dl>
              )}
              {key === "documentsUploaded" && (fileProps ? (
                <DriverDocumentsFields driverId={driverId} files={fileProps.files}
                  onChange={fileProps.onChange} disabled={fileProps.disabled} />
              ) : attachments.length > 0 && (
                <ul className={styles.documents}>
                  {attachments.map(document => <li key={document.id}><a href={documentUrl(document.id)}>{document.name}</a></li>)}
                </ul>
              ))}
            </div>;
          })}
        </div>
      </section>
    ))}
  </div>;
}
