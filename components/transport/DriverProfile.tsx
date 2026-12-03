"use client";

import { additionalDriverFields, driverProfileGroups } from "@/lib/driver-profile";
import { DRIVER_DOCUMENT_TYPES, type DriverDocument } from "@/lib/driver-documents";
import { useId, type ReactNode } from "react";
import styles from "./driver-profile.module.css";

export type ProfileValues = Record<string, string | undefined>;

const existingFormFields = new Set(["email", "experience"]);
const requiredFields = new Set(["name", "phone", "licenceNo", "licenceExpiry"]);

const profileSections = Object.entries({ ...driverProfileGroups, "Additional driver details": additionalDriverFields });

function ProfileSectionLinks({ prefix }: { prefix: string }) {
  return <nav className={styles.sectionLinks} aria-label="Driver profile sections">
    {Object.keys(driverProfileGroups).map((group, index) => (
      <button className="btn sm" type="button" key={group} onClick={() => {
        const section = document.getElementById(`${prefix}-${index}`);
        section?.focus({ preventScroll: true });
        section?.scrollIntoView({ block: "start" });
      }}>{group}</button>
    ))}
  </nav>;
}

const statusOptions: Record<string, string[]> = {
  backgroundStatus: ["SUCCESS", "IN_PROGRESS", "PENDING", "FAILED"],
  policeVerificationStatus: ["SUCCESS", "IN_PROGRESS", "PENDING", "FAILED"],
  medicalStatus: ["SUCCESS", "IN_PROGRESS", "PENDING", "FAILED"],
  trainingVerificationStatus: ["SUCCESS", "IN_PROGRESS", "PENDING", "FAILED"],
  trainingStatus: ["COMPLETED", "IN_PROGRESS", "PENDING"],
  complianceStatus: ["Compliant", "Non-compliant", "Pending"],
  approvalStatus: ["Success", "Pending", "Rejected"],
};

export function DriverStatusBadge({ value }: { value?: string }) {
  const status = value?.trim().toLowerCase();
  const tone = ["success", "compliant", "approved", "done", "verified", "completed"].includes(status || "") ? "ok"
    : ["non-compliant", "rejected", "failed", "expired"].includes(status || "") ? "bad"
    : status ? "warn" : "";
  return <span className={`chip ${tone}`}>{value?.replaceAll("_", " ") || "Not recorded"}</span>;
}

export function DriverProfileFields({ values, onChange, fileFields, requireLicense = true }: {
  values: ProfileValues;
  onChange: (key: string, value: string) => void;
  fileFields: { profileImage: ReactNode; louDocument: ReactNode; documentsUploaded: ReactNode };
  requireLicense?: boolean;
}) {
  const prefix = useId();
  return <>
    <div className="full"><ProfileSectionLinks prefix={prefix} /></div>
    {profileSections.map(([group, fields], index) => (
    <fieldset className={`full ${styles.group}`} key={group} id={`${prefix}-${index}`} tabIndex={-1}>
      <legend>{group}</legend>
      <div className={styles.grid}>
        {fields.filter(([key]) => !existingFormFields.has(key)).map(([key, label, kind]) => {
          if (kind === "file") return <div key={key}>{fileFields[key]}</div>;
          const value = values[key] ?? "";
          const update = (next: string) => onChange(key, next);
          const options = statusOptions[key];
          return <div className={kind === "textarea" ? styles.wide : undefined} key={key}>
            <label className="admin-field">
            {label}
            {kind === "readonly" ? (
              <output>{value || "—"}</output>
            ) : kind === "textarea" ? (
              <textarea rows={3} value={value} onChange={event => update(event.target.value)} />
            ) : (
              <>
                <input type={kind || (key === "alternatePhone" || key === "phone" ? "tel" : "text")}
                  value={kind === "datetime-local" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : value}
                  onChange={event => update(event.target.value)} maxLength={4000}
                  required={requiredFields.has(key) && (requireLicense || (key !== "licenceNo" && key !== "licenceExpiry"))}
                  min={kind === "number" ? 0 : undefined} list={options ? `driver-options-${key}` : undefined} />
                {options && <datalist id={`driver-options-${key}`}>
                  {options.map(option => <option value={option} key={option} />)}
                </datalist>}
              </>
            )}
            </label>
            {key === "documentsUploaded" && fileFields.documentsUploaded}
          </div>;
        })}
      </div>
    </fieldset>
    ))}
  </>;
}

export function DriverProfileDetails({ driverId, values, documents }: {
  driverId: string;
  values: ProfileValues;
  documents: DriverDocument[];
}) {
  const prefix = useId();
  const photo = documents.filter(document => document.kind === "profile").at(-1);
  const lou = documents.filter(document => document.kind === "lou").at(-1);
  const attachments = documents.filter(document => document.kind !== "profile" && document.kind !== "lou");
  const documentUrl = (document: DriverDocument) =>
    `/api/driver-documents/${encodeURIComponent(driverId)}?document=${encodeURIComponent(document.id)}`;
  const documentValues: Record<string, ReactNode> = {
    profileImage: photo ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={styles.photo} src={documentUrl(photo)} alt={`Profile of ${values.name}`} />
    ) : "Not uploaded",
    louDocument: lou ? <a href={documentUrl(lou)}>{lou.name}</a> : "Not uploaded",
    profileImageUpdatedAt: photo?.uploadedAt || "—",
    documentsUploaded: (
      <>
        {values.documentsUploaded}
        {attachments.length > 0 && <ul className={styles.documents}>
          {attachments.map(document => <li key={document.id}>
            <strong>{DRIVER_DOCUMENT_TYPES[document.kind]}</strong>
            <a href={documentUrl(document)}>{document.name}</a>
          </li>)}
        </ul>}
        {!attachments.length && !values.documentsUploaded && "No documents uploaded."}
      </>
    ),
  };
  const details: ProfileValues = { ...values, policeVerificationStatus: values.policeVerificationStatus ?? values.policeVerified };

  return <div className={styles.sections}>
    <ProfileSectionLinks prefix={prefix} />
    {profileSections.map(([group, fields], index) => (
      <section className={styles.section} key={group} id={`${prefix}-${index}`} tabIndex={-1}
        aria-labelledby={`${prefix}-heading-${index}`}>
        <h4 id={`${prefix}-heading-${index}`}>{group}</h4>
        <dl className={styles.grid}>
          {fields.map(([key, label, kind]) => (
            <div key={key} className={kind === "textarea" ? styles.wide : undefined}>
              <dt>{label}</dt>
              <dd>
                {documentValues[key] ?? (statusOptions[key]
                  ? <DriverStatusBadge value={details[key]} />
                  : details[key] || "—")}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ))}
  </div>;
}
