"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { VEHICLE_DOCUMENT_API, VEHICLE_DOCUMENT_PATH } from "@/lib/transport/vehicle-documents";

type Alert = { id: string; vehicleId: string; regNo: string; name: string; label: string; expiryDate: string };

export function VehicleDocumentAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${VEHICLE_DOCUMENT_API}/alerts`, { cache: "no-store", signal: controller.signal });
        if (response.ok) setAlerts((await response.json()).alerts);
      } catch { /* Keep the last successful alert list during a transient refresh failure. */ }
    }
    void load();
    const interval = window.setInterval(load, 5 * 60_000);
    window.addEventListener("focus", load);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", load);
    };
  }, []);
  if (!alerts.length) return null;
  return (
    <section className="panel" aria-label="Expired vehicle documents">
      <div className="row between">
        <strong className="chip bad">{alerts.length} expired vehicle {alerts.length === 1 ? "document" : "documents"}</strong>
        <Link href={`${VEHICLE_DOCUMENT_PATH}?expiry=Expired`} className="btn sm">Review expired documents</Link>
      </div>
      <ul>
        {alerts.slice(0, 4).map(alert => (
          <li key={alert.id}>
            <Link href={`${VEHICLE_DOCUMENT_PATH}/${encodeURIComponent(alert.vehicleId)}`}>{alert.regNo}</Link>
            {" · "}{alert.label} ({alert.name}) expired {alert.expiryDate}
          </li>
        ))}
      </ul>
    </section>
  );
}
