"use client";
import { useCallback, useEffect, useState } from "react";
import type { FuelLogRecord, MaintenanceJobRecord, VehicleRecord } from "@/lib/db/types";

export default function FuelAndMaintenancePage() {
  const [tab, setTab] = useState<"jobs" | "fuel">("jobs");
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [fuel, setFuel] = useState<FuelLogRecord[]>([]);
  const [jobs, setJobs] = useState<MaintenanceJobRecord[]>([]);

  const [fuelOpen, setFuelOpen] = useState(false);
  const [fVeh, setFVeh] = useState("");
  const [fLitres, setFLitres] = useState("50");
  const [fAmt, setFAmt] = useState("4750");
  const [fOdo, setFOdo] = useState("");
  const [fNote, setFNote] = useState("");

  const [jobOpen, setJobOpen] = useState(false);
  const [jVeh, setJVeh] = useState("");
  const [jType, setJType] = useState("Periodic service");
  const [jDesc, setJDesc] = useState("");
  const [jGarage, setJGarage] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setVehicles(json.vehicles || []);
      setFuel(json.fuel || []);
      setJobs(json.jobs || []);
      if (json.vehicles?.[0]?.id) {
        const first = json.vehicles[0];
        setFVeh((prev) => prev || first.id);
        setJVeh((prev) => prev || first.id);
        setFOdo((prev) => prev || String(first.odo + 150));
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveFuel(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "log_fuel", vehicleId: fVeh, litres: Number(fLitres), amount: Number(fAmt), odo: Number(fOdo), note: fNote }),
    });
    if (res.ok) {
      setFuelOpen(false);
      await load();
    }
  }

  async function saveJob(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_job", vehicleId: jVeh, type: jType, desc: jDesc, garage: jGarage }),
    });
    if (res.ok) {
      setJobOpen(false);
      setJDesc("");
      await load();
    }
  }

  async function updateJobStatus(jobId: string, status: "In workshop" | "Closed") {
    const cost = status === "Closed" ? 3500 : undefined;
    await fetch("/api/fleet", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_job", jobId, status, cost }),
    });
    await load();
  }

  async function reviewFuel(fuelId: string) {
    await fetch("/api/fleet", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review_fuel", fuelId }),
    });
    await load();
  }

  const totalDieselCost = fuel.reduce((s, f) => s + f.amount, 0);
  const totalRepairCost = jobs.reduce((s, j) => s + (j.cost || 0), 0);
  const openJobs = jobs.filter((j) => j.status !== "Closed").length;

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Fuel &amp; maintenance</h1>
          <p className="sub">Diesel fills, mileage monitoring &amp; workshop repair jobs</p>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => setFuelOpen(true)}>+ Log diesel fill</button>
          <button type="button" className="btn pri" onClick={() => setJobOpen(true)}>+ New repair job</button>
        </div>
      </div>

      <div className="stats">
        <div className="stat"><span>Open repair jobs</span><b style={{ color: openJobs ? "var(--red)" : undefined }}>{openJobs}</b></div>
        <div className="stat"><span>Diesel fills logged</span><b>{fuel.length}</b></div>
        <div className="stat"><span>Total diesel spend</span><b>₹{totalDieselCost.toLocaleString("en-IN")}</b></div>
        <div className="stat"><span>Maintenance spend</span><b>₹{totalRepairCost.toLocaleString("en-IN")}</b></div>
      </div>

      <section className="panel">
        <div className="seg" style={{ marginBottom: 12 }}>
          <button type="button" aria-pressed={tab === "jobs"} onClick={() => setTab("jobs")}>Repair &amp; service jobs ({jobs.length})</button>
          <button type="button" aria-pressed={tab === "fuel"} onClick={() => setTab("fuel")}>Diesel log ({fuel.length})</button>
        </div>

        {tab === "jobs" ? (
          <table>
            <thead>
              <tr><th>Opened</th><th>Bus</th><th>Type</th><th>Details</th><th>Garage</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const v = vehicles.find((x) => x.id === j.vehicleId);
                return (
                  <tr key={j.id}>
                    <td>{j.openedOn}</td>
                    <td>{v ? <span className="plate">{v.regNo}</span> : "—"}</td>
                    <td><b>{j.type}</b></td>
                    <td>{j.desc}<div className="muted" style={{ fontSize: 12 }}>By: {j.by}</div></td>
                    <td>{j.garage || "—"}</td>
                    <td>
                      <span className={`chip ${j.status === "Closed" ? "ok" : j.status === "In workshop" ? "bad" : "warn"}`}>
                        {j.status}
                      </span>
                    </td>
                    <td>
                      <div className="row">
                        {j.status === "Reported" && (
                          <button type="button" className="btn sm" onClick={() => updateJobStatus(j.id, "In workshop")}>
                            Send to workshop
                          </button>
                        )}
                        {j.status !== "Closed" && (
                          <button type="button" className="btn sm pri" onClick={() => updateJobStatus(j.id, "Closed")}>
                            Close job
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table>
            <thead>
              <tr><th>Date</th><th>Bus</th><th>Litres</th><th>Amount</th><th>Odometer</th><th>Paid by</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {fuel.map((f) => {
                const v = vehicles.find((x) => x.id === f.vehicleId);
                return (
                  <tr key={f.id}>
                    <td>{f.date}</td>
                    <td>{v ? <span className="plate">{v.regNo}</span> : "—"}</td>
                    <td>{f.litres} L</td>
                    <td>₹{f.amount.toLocaleString("en-IN")}</td>
                    <td>{f.odo.toLocaleString("en-IN")} km</td>
                    <td>{f.paidBy}<div className="muted" style={{ fontSize: 12 }}>{f.note}</div></td>
                    <td>{f.reviewed ? <span className="chip ok">Reviewed</span> : <span className="chip warn">Pending review</span>}</td>
                    <td>
                      {!f.reviewed && (
                        <button type="button" className="btn sm" onClick={() => reviewFuel(f.id)}>Mark reviewed</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {fuelOpen && (
        <div className="modal-bg" onClick={() => setFuelOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Log diesel fill</h2>
            <form onSubmit={saveFuel} style={{ display: "grid", gap: 10 }}>
              <select value={fVeh} onChange={(e) => setFVeh(e.target.value)}>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo}</option>)}
              </select>
              <input type="number" placeholder="Litres" value={fLitres} onChange={(e) => setFLitres(e.target.value)} required />
              <input type="number" placeholder="Amount (₹)" value={fAmt} onChange={(e) => setFAmt(e.target.value)} required />
              <input type="number" placeholder="Odometer (km)" value={fOdo} onChange={(e) => setFOdo(e.target.value)} required />
              <input placeholder="Bunk / coupon note" value={fNote} onChange={(e) => setFNote(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setFuelOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Save fill</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {jobOpen && (
        <div className="modal-bg" onClick={() => setJobOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>New repair / service job</h2>
            <form onSubmit={saveJob} style={{ display: "grid", gap: 10 }}>
              <select value={jVeh} onChange={(e) => setJVeh(e.target.value)}>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.regNo}</option>)}
              </select>
              <input placeholder="Work type (e.g. Brakes, Tyres, Periodic service)" value={jType} onChange={(e) => setJType(e.target.value)} required />
              <textarea rows={3} placeholder="Details…" value={jDesc} onChange={(e) => setJDesc(e.target.value)} required />
              <input placeholder="Garage name (optional)" value={jGarage} onChange={(e) => setJGarage(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setJobOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Open job</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
