"use client";
import { useCallback, useEffect, useState } from "react";
import type { AlertRecord } from "@/lib/db/types";

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [showAcked, setShowAcked] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setAlerts(json.alerts || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function ack(alertId: string) {
    await fetch("/api/notices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ack_alert", alertId }),
    });
    await load();
  }

  const list = showAcked ? alerts : alerts.filter((a) => !a.acked_at);

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Safety &amp; operational alerts</h1>
          <p className="sub">Left-on-bus, overspeed (&gt;40 km/h), SOS, failed pre-trip checks, device offline &amp; expiry warnings</p>
        </div>
        <div className="seg">
          <button type="button" aria-pressed={!showAcked} onClick={() => setShowAcked(false)}>Open ({alerts.filter((a) => !a.acked_at).length})</button>
          <button type="button" aria-pressed={showAcked} onClick={() => setShowAcked(true)}>All ({alerts.length})</button>
        </div>
      </div>

      <section className="panel">
        {list.length === 0 ? (
          <p className="muted">No open alerts.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Type</th><th>Message</th><th>Time</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td><span className={`chip ${a.severity === 0 ? "bad" : "warn"}`}>{a.kind.replaceAll("_", " ")}</span></td>
                  <td>{a.message}</td>
                  <td>{new Date(a.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}</td>
                  <td>{a.acked_at ? <span className="chip ok">Acknowledged</span> : <span className="chip bad">Open</span>}</td>
                  <td>
                    {!a.acked_at && (
                      <button type="button" className="btn sm" onClick={() => ack(a.id)}>Acknowledge</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
