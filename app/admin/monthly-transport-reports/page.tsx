"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { DataTable, type TableColumn } from "@/components/admin/DataTable";
import type { MonthlyTransportMail } from "@/lib/transport/monthly-transport-report";

const endpoint = "/api/admin/monthly-transport-reports";
type HistoryEntry = Omit<MonthlyTransportMail, "schoolId" | "snapshot">;
type PageData = { recipient: string; history: HistoryEntry[]; emailConfigured: boolean; currentMonth: string; defaultMonth: string };

async function request<T>(init?: RequestInit): Promise<T> {
  const response = await fetch(endpoint, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to complete the report request.");
  return data;
}

const historyColumns: TableColumn<HistoryEntry>[] = [
  { key: "month", label: "Report Month" },
  { key: "recipient", label: "Recipient" },
  { key: "trigger", label: "Trigger" },
  { key: "actor", label: "Requested By" },
  { key: "status", label: "Status", render: row => <span className={`chip ${row.status === "Accepted" ? "ok" : row.status === "Failed" ? "bad" : "warn"}`}>
    {row.status === "Accepted" ? "Accepted by provider" : row.status}
  </span> },
  { key: "attempts", label: "Attempts" },
  { key: "attemptedAt", label: "Last Attempt (IST)", render: row => new Date(row.attemptedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) },
  { key: "error", label: "Result", render: row => row.error || row.providerId || "—" },
];

export default function MonthlyTransportReportsPage() {
  const [data, setData] = useState<PageData>();
  const [recipient, setRecipient] = useState("");
  const [month, setMonth] = useState("");
  const [busy, setBusy] = useState<"saving" | "sending" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pendingRequest = useRef<{ month: string; recipient: string; id: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal, initialize = false) => {
    try {
      const result = await request<PageData>({ signal });
      if (signal?.aborted) return;
      setData(result);
      if (initialize) { setRecipient(result.recipient); setMonth(result.defaultMonth); setError(""); }
    } catch (reason) { if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "Unable to load report settings."); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal, true);
    return () => controller.abort();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy("saving"); setNotice(""); setError("");
    try {
      const result = await request<{ recipient: string }>({
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipient }),
      });
      setRecipient(result.recipient);
      setData(current => current ? { ...current, recipient: result.recipient } : current);
      setNotice("Report recipient saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save the recipient."); }
    finally { setBusy(null); }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy("sending"); setNotice(""); setError("");
    try {
      const to = data?.recipient ?? "";
      if (pendingRequest.current?.month !== month || pendingRequest.current.recipient !== to) {
        const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
        pendingRequest.current = { month, recipient: to, id };
      }
      await request({
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, requestId: pendingRequest.current.id }),
      });
      pendingRequest.current = null;
      setNotice("The email provider accepted the report with both attachments.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to send the report."); }
    finally { await load(); setBusy(null); }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <header className="portal-highlight"><h1>Monthly Email Reports</h1>
        <p className="sub">On the 1st of each month (IST), send the previous month’s transport operations report as Excel and PDF attachments.</p>
      </header>
      {error && <div role="alert" className="panel" style={{ color: "#991b1b" }}>{error}{!data && <button className="btn sm" onClick={() => void load(undefined, true)}>Retry</button>}</div>}
      {notice && <div role="status" className="panel">{notice}</div>}
      {data && <>
        {!data.emailConfigured && <p className="panel" role="status">Email sending requires a configured Resend key and sender address.</p>}
        <div className="grid">
          <section className="panel">
            <h2>Report Recipient</h2>
            <form className="stack" onSubmit={save}>
              <label className="admin-field">Recipient email<input type="email" required maxLength={254} value={recipient}
                onChange={event => setRecipient(event.target.value)} disabled={!!busy} /></label>
              <div><button className="btn pri" disabled={!!busy}>{busy === "saving" ? "Saving…" : "Save Recipient"}</button></div>
            </form>
          </section>
          <section className="panel">
            <h2>Send a Report</h2>
            <form className="stack" onSubmit={send}>
              <label className="admin-field">Report month<input type="month" required value={month} max={data.currentMonth}
                onChange={event => setMonth(event.target.value)} disabled={!!busy} /></label>
              <p className="muted">{data.recipient ? `Sending to ${data.recipient}.` : "Save a recipient to enable manual sending."}
                {month === data.currentMonth && " The current month includes records through today."}</p>
              <div><button className="btn pri" disabled={!!busy || !data.recipient || !data.emailConfigured}>
                {busy === "sending" ? "Sending…" : "Send Report Now"}
              </button></div>
            </form>
          </section>
        </div>
      </>}
      <h2>Email History</h2>
      <DataTable columns={historyColumns} rows={data?.history ?? []} rowKey={row => row.id} loading={!data && !error}
        emptyText="No report emails have been attempted." />
    </div>
  );
}
