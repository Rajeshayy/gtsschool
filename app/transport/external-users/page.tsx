"use client";
import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";

import { PasswordInput } from "@/components/auth/PasswordInput";
import "@/components/auth/auth.css";
import "./external-users.css";

import { EXTERNAL_DOCUMENT_FIELD_PREFIX, EXTERNAL_DOCUMENT_TYPES, EXTERNAL_DOCUMENT_LIMIT, EXTERNAL_ID_TYPES, type ExternalTransportProfile } from "@/lib/external-transport";
import { todayIST } from "@/lib/db/constants";
const emptyForm = { fullName: "", email: "", password: "", phone: "", qualification: "", address: "", dateOfBirth: "", gender: "", company: "", designation: "", experience: "", emergencyName: "", emergencyPhone: "", idType: "", idNumber: "" };
type ExternalUser = { id: string; fullName: string; email: string; active: boolean; phone?: string; profile?: ExternalTransportProfile | null };
export default function ExternalUsersPage() {
  const [users, setUsers] = useState<ExternalUser[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const res = await fetch("/api/transport/external-users", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Unable to load accounts.");
    setUsers(data.users);
  }, []);
  useEffect(() => { void load().catch(err => setError(err.message)).finally(() => setLoading(false)); }, [load]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    const formElement = e.currentTarget;
    try {
      const payload = new FormData(formElement);
      const res = await fetch("/api/transport/external-users", { method: "POST", body: payload });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Unable to create login.");
      const user: ExternalUser = data.user;
      setUsers(previous => [...previous.filter(account => account.id !== user.id), user]);
      setMessage(`Login created for ${user.email}. They can sign in at /login.`);
      formElement.reset();
      setForm(emptyForm);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to create login."); }
    finally { setBusy(false); }
  }
  async function toggle(user: ExternalUser) {
    setBusy(true); setError(""); setMessage("");
    try {
      const res = await fetch("/api/transport/external-users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: user.id, active: !user.active }) });
      const data = await res.json(); if (!res.ok) throw Error(data.error || "Unable to update access.");
      setMessage(data.message); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to update access."); }
    finally { setBusy(false); }
  }
  return <div className="stack" style={{ gap: 20 }}>
    <div><h1>Transport Supervisor</h1><p className="muted">Create a login that can manage vehicle repair complaints and view student names, classes, and routes.</p></div>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <form className="panel stack external-person-form" style={{ gap: 12, maxWidth: 960 }} onSubmit={create}>
      <h2 style={{ marginBottom: 0 }}>Create a Transport Supervisor account</h2>
      <p className="muted" style={{ marginTop: 0 }}>Personal details and documents are visible only to authorized school and transport administrators. Fields marked * are required.</p>
      <h3>Login credentials</h3>
      <label>Full name *<input name="fullName" required maxLength={120} value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })} /></label>
      <label>Login email *<input name="email" required type="email" maxLength={254} autoComplete="off" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
      <PasswordInput id="external-access-password" name="password" label="Password *" hint="Use at least 12 characters." minLength={12} maxLength={128} autoComplete="new-password" value={form.password} onChange={password => setForm({ ...form, password })} />
      <h3>Personal &amp; contact details</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 14 }}>
        <label>Mobile number *<input name="phone" type="tel" required maxLength={30} autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
        <label>Qualification *<input name="qualification" required maxLength={200} placeholder="Highest qualification" value={form.qualification} onChange={e => setForm({ ...form, qualification: e.target.value })} /></label>
        <label>Date of birth<input name="dateOfBirth" type="date" max={todayIST()} value={form.dateOfBirth} onChange={e => setForm({ ...form, dateOfBirth: e.target.value })} /></label>
        <label>Gender<select name="gender" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}><option value="">Select (optional)</option>{["Female", "Male", "Other", "Prefer not to say"].map(g => <option key={g}>{g}</option>)}</select></label>
        <label>Company / agency<input name="company" maxLength={200} value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} /></label>
        <label>Designation<input name="designation" maxLength={200} value={form.designation} onChange={e => setForm({ ...form, designation: e.target.value })} /></label>
        <label>Relevant experience<input name="experience" maxLength={50} placeholder="e.g. 3 years in transport" value={form.experience} onChange={e => setForm({ ...form, experience: e.target.value })} /></label>
        <label>Emergency contact name<input name="emergencyName" maxLength={200} value={form.emergencyName} onChange={e => setForm({ ...form, emergencyName: e.target.value })} /></label>
        <label>Emergency contact mobile<input name="emergencyPhone" type="tel" maxLength={30} value={form.emergencyPhone} onChange={e => setForm({ ...form, emergencyPhone: e.target.value })} /></label>
      </div>
      <label>Residential address *<textarea name="address" required maxLength={1000} rows={3} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} style={{ width: "100%" }} /></label>
      <h3>Identity &amp; supporting documents</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 14 }}>
        <div><label htmlFor="external-id-type">ID proof type *</label><select name="idType" id="external-id-type" required value={form.idType} onChange={e => setForm({ ...form, idType: e.target.value })}><option value="">Select ID proof</option>{EXTERNAL_ID_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
        <label>ID proof number *<input name="idNumber" required maxLength={100} value={form.idNumber} onChange={e => setForm({ ...form, idNumber: e.target.value })} /></label>
        {Object.entries(EXTERNAL_DOCUMENT_TYPES).map(([kind, label]) => <label key={kind}>{label}{kind === "identity" ? " *" : " (optional)"}<input name={`${EXTERNAL_DOCUMENT_FIELD_PREFIX}${kind}`} type="file" required={kind === "identity"} accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={e => {
          const file = e.target.files?.[0];
          const message = file && (file.size > EXTERNAL_DOCUMENT_LIMIT || !file.size)
            ? `${label} must be between 1 byte and 5 MB.` : "";
          e.target.setCustomValidity(message);
          if (message) e.target.reportValidity();
        }} /></label>)}
      </div>
      <p className="muted">Upload ID proof (required). Qualification, address proof, and verification documents are optional. PDF, JPG, or PNG; maximum 5 MB per file.</p>
      <button className="btn pri" disabled={busy || loading}>{busy ? "Saving…" : "Create restricted login"}</button>
    </form>
    <div className="panel" style={{ overflowX: "auto" }}><h2>Transport Supervisor accounts</h2>
      {loading ? <p>Loading accounts…</p> : <table><thead><tr><th>Name</th><th>Login email</th><th>Mobile</th><th>Details</th><th>Status</th><th>Access</th></tr></thead><tbody>
        {users.map(u => <Fragment key={u.id}><tr><td>{u.fullName}</td><td>{u.email}</td><td>{u.phone || "—"}</td><td><button className="btn sm" aria-expanded={expanded === u.id} onClick={() => setExpanded(expanded === u.id ? null : u.id)}>{expanded === u.id ? "Hide details" : "View details"}</button></td><td>{u.active ? "Active" : "Revoked"}</td><td><button className="btn sm" disabled={busy} onClick={() => void toggle(u)}>{u.active ? "Revoke access" : "Enable access"}</button></td></tr>
        {expanded === u.id && <tr><td colSpan={6}><div className="stack" style={{ gap: 12, padding: 12 }}>
          {u.profile ? <><dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, whiteSpace: "normal" }}>
            {Object.entries({ Qualification: u.profile.qualification, Address: u.profile.address, "Date of birth": u.profile.dateOfBirth, Gender: u.profile.gender, Company: u.profile.company, Designation: u.profile.designation, Experience: u.profile.experience, "Emergency contact": u.profile.emergencyName, "Emergency mobile": u.profile.emergencyPhone, "ID type": u.profile.idType, "ID number": u.profile.idNumber }).map(([label, value]) => <div key={label}><dt className="muted">{label}</dt><dd style={{ margin: 0, overflowWrap: "anywhere" }}>{value || "—"}</dd></div>)}
          </dl><strong>Documents</strong>{u.profile.documents?.length ? u.profile.documents.map(d => <a key={d.id} href={`/api/transport/external-users/${u.id}/documents?document=${encodeURIComponent(d.id)}`}>{EXTERNAL_DOCUMENT_TYPES[d.kind]}: {d.name}</a>) : <span className="muted">No documents uploaded.</span>}</> : <p className="muted">This existing account has no additional personal details on file.</p>}
        </div></td></tr>}</Fragment>)}
        {!users.length && <tr><td colSpan={6}>No Transport Supervisor accounts yet.</td></tr>}
      </tbody></table>}
    </div>
  </div>;
}
