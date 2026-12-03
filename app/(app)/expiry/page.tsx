"use client";
import { useCallback, useEffect, useState } from "react";
import { daysUntil } from "@/lib/db/constants";
import type { DriverRecord, VehicleRecord } from "@/lib/db/types";

interface ExpiryItem {
  id: string;
  targetKind: "vehicle" | "driver";
  targetId: string;
  field: string;
  docName: string;
  category: "Bus papers" | "Safety kit" | "Driver documents";
  subject: string;
  isPlate: boolean;
  expiryDate: string;
  diff: number;
}

export default function ExpiryAlertsPage() {
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [bucket, setBucket] = useState<"act" | "exp" | "7" | "60">("act");
  const [cat, setCat] = useState("All");

  const [renewItem, setRenewItem] = useState<ExpiryItem | null>(null);
  const [newDate, setNewDate] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setVehicles(json.vehicles || []);
      setDrivers(json.drivers || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const items: ExpiryItem[] = [];
  vehicles.forEach((v) => {
    const vDocs: [string, string, ExpiryItem["category"], string][] = [
      ["fcExpiry", "Fitness certificate (FC)", "Bus papers", v.fcExpiry],
      ["permitExpiry", "Permit", "Bus papers", v.permitExpiry],
      ["insuranceExpiry", "Insurance", "Bus papers", v.insuranceExpiry],
      ["pucExpiry", "PUC", "Bus papers", v.pucExpiry],
      ["taxExpiry", "Road tax", "Bus papers", v.taxExpiry],
      ["gpsCertExpiry", "GPS device certificate / SIM", "Bus papers", v.gpsCertExpiry],
      ["extinguisherExpiry", "Fire extinguisher", "Safety kit", v.extinguisherExpiry],
      ["firstAidExpiry", "First-aid kit", "Safety kit", v.firstAidExpiry],
      ["speedGovDue", "Speed governor", "Safety kit", v.speedGovDue],
    ];
    vDocs.forEach(([field, docName, category, d]) => {
      items.push({
        id: `${v.id}_${field}`,
        targetKind: "vehicle",
        targetId: v.id,
        field,
        docName,
        category,
        subject: v.regNo,
        isPlate: true,
        expiryDate: d,
        diff: daysUntil(d),
      });
    });
  });

  drivers.forEach((d) => {
    const dDocs: [string, string, string][] = [
      ["licenceExpiry", "Driving licence", d.licenceExpiry],
      ["badgeExpiry", "PSV badge", d.badgeExpiry],
      ["policeExpiry", "Police verification", d.policeExpiry],
      ["medicalExpiry", "Medical / eye test", d.medicalExpiry],
    ];
    dDocs.forEach(([field, docName, dt]) => {
      items.push({
        id: `${d.id}_${field}`,
        targetKind: "driver",
        targetId: d.id,
        field,
        docName,
        category: "Driver documents",
        subject: d.name,
        isPlate: false,
        expiryDate: dt,
        diff: daysUntil(dt),
      });
    });
  });

  items.sort((a, b) => a.diff - b.diff);

  const expiredCount = items.filter((x) => x.diff < 0).length;
  const within7 = items.filter((x) => x.diff >= 0 && x.diff <= 7).length;
  const within15 = items.filter((x) => x.diff > 7 && x.diff <= 15).length;
  const within30 = items.filter((x) => x.diff > 15 && x.diff <= 30).length;
  const next60 = items.filter((x) => x.diff > 30 && x.diff <= 60).length;

  const shown = items.filter((x) => {
    if (cat !== "All" && x.category !== cat) return false;
    if (bucket === "exp") return x.diff < 0;
    if (bucket === "7") return x.diff <= 7;
    if (bucket === "60") return x.diff > 30 && x.diff <= 60;
    return x.diff <= 30;
  });

  async function saveRenewal(e: React.FormEvent) {
    e.preventDefault();
    if (!renewItem || !newDate) return;
    const res = await fetch("/api/fleet", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "renew_expiry",
        targetKind: renewItem.targetKind,
        targetId: renewItem.targetId,
        field: renewItem.field,
        newDate,
      }),
    });
    if (res.ok) {
      setRenewItem(null);
      setToast("Renewal date updated");
      setTimeout(() => setToast(null), 3500);
      await load();
    }
  }

  return (
    <>
      <h1>Expiry alerts</h1>
      <p className="sub">Vehicle papers, safety kit, service &amp; driver documents · alerts at 30, 15 and 7 days before expiry</p>

      <div className="stats">
        <div className="stat"><span>Expired</span><b style={{ color: expiredCount ? "var(--red)" : undefined }}>{expiredCount}</b></div>
        <div className="stat"><span>Within 7 days</span><b style={{ color: within7 ? "var(--warn)" : undefined }}>{within7}</b></div>
        <div className="stat"><span>Within 15 days</span><b>{within15}</b></div>
        <div className="stat"><span>Within 30 days</span><b>{within30}</b></div>
        <div className="stat"><span>Next 31–60 days</span><b>{next60}</b></div>
      </div>

      <section className="panel">
        <div className="row between" style={{ marginBottom: 12 }}>
          <div className="seg">
            <button type="button" aria-pressed={bucket === "act"} onClick={() => setBucket("act")}>Needs action (30 days)</button>
            <button type="button" aria-pressed={bucket === "exp"} onClick={() => setBucket("exp")}>Expired</button>
            <button type="button" aria-pressed={bucket === "7"} onClick={() => setBucket("7")}>Within 7 days</button>
            <button type="button" aria-pressed={bucket === "60"} onClick={() => setBucket("60")}>Next 60 days</button>
          </div>
          <div className="seg">
            {["All", "Bus papers", "Safety kit", "Driver documents"].map((c) => (
              <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>
            ))}
          </div>
        </div>

        <table>
          <thead>
            <tr><th>Document</th><th>Bus / Driver</th><th>Expiry date</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody>
            {shown.map((x) => (
              <tr key={x.id}>
                <td><b>{x.docName}</b><div className="muted" style={{ fontSize: 12 }}>{x.category}</div></td>
                <td>{x.isPlate ? <span className="plate">{x.subject}</span> : <b>{x.subject}</b>}</td>
                <td>{x.expiryDate}</td>
                <td>
                  {x.diff < 0 ? (
                    <span className="chip bad">Expired {Math.abs(x.diff)} days ago</span>
                  ) : x.diff <= 7 ? (
                    <span className="chip bad">{x.diff} days left</span>
                  ) : (
                    <span className="chip warn">{x.diff} days left</span>
                  )}
                </td>
                <td>
                  <div className="row">
                    <a
                      className="btn sm"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={`https://wa.me/?text=${encodeURIComponent(`Reminder: ${x.docName} for ${x.subject} expires on ${x.expiryDate}. Please renew immediately.`)}`}
                    >
                      WhatsApp reminder
                    </a>
                    <button
                      type="button"
                      className="btn sm pri"
                      onClick={() => {
                        setRenewItem(x);
                        setNewDate(x.expiryDate);
                      }}
                    >
                      Update renewal
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {renewItem && (
        <div className="modal-bg" onClick={() => setRenewItem(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 10 }}>Update {renewItem.docName}</h2>
            <p className="muted" style={{ marginBottom: 12 }}>{renewItem.subject}</p>
            <form onSubmit={saveRenewal} style={{ display: "grid", gap: 12 }}>
              <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} required />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setRenewItem(null)}>Cancel</button>
                <button type="submit" className="btn pri">Save new expiry</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
