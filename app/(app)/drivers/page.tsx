"use client";
import { useCallback, useEffect, useState } from "react";
import { daysUntil } from "@/lib/db/constants";
import type { DriverRecord, VehicleRecord } from "@/lib/db/types";

export default function DriversPage() {
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [addOpen, setAddOpen] = useState(false);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [licenceNo, setLicenceNo] = useState("");
  const [badgeNo, setBadgeNo] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setDrivers(json.drivers || []);
      setVehicles(json.vehicles || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addDriver(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_driver", name, phone, licenceNo, badgeNo }),
    });
    if (res.ok) {
      setAddOpen(false);
      setName("");
      setPhone("");
      setLicenceNo("");
      setBadgeNo("");
      await load();
    }
  }

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Drivers &amp; attenders</h1>
          <p className="sub">Licence, PSV badge, police verification &amp; medical validity</p>
        </div>
        <button type="button" className="btn pri" onClick={() => setAddOpen(true)}>+ Add driver</button>
      </div>

      <section className="panel">
        <table>
          <thead>
            <tr><th>Driver</th><th>Phone</th><th>Assigned bus</th><th>Licence</th><th>PSV badge</th><th>Police verification</th><th>Medical</th></tr>
          </thead>
          <tbody>
            {drivers.map((d) => {
              const v = vehicles.find((x) => x.driverId === d.id);
              return (
                <tr key={d.id}>
                  <td><b>{d.name}</b></td>
                  <td>{d.phone}</td>
                  <td>{v ? <span className="plate">{v.regNo}</span> : <span className="chip">Spare</span>}</td>
                  <td>
                    <div style={{ fontFamily: "monospace", fontSize: 12 }}>{d.licenceNo}</div>
                    <span className={`chip ${daysUntil(d.licenceExpiry) <= 30 ? "warn" : "ok"}`}>
                      {d.licenceExpiry}
                    </span>
                  </td>
                  <td>
                    <div>{d.badgeNo || "—"}</div>
                    <span className={`chip ${daysUntil(d.badgeExpiry) < 0 ? "bad" : "ok"}`}>
                      {daysUntil(d.badgeExpiry) < 0 ? "Expired" : d.badgeExpiry}
                    </span>
                  </td>
                  <td>
                    <span className={`chip ${d.policeVerified === "Done" ? "ok" : "warn"}`}>{d.policeVerified}</span>
                  </td>
                  <td>
                    <span className={`chip ${daysUntil(d.medicalExpiry) <= 15 ? "warn" : "ok"}`}>{d.medicalExpiry}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {addOpen && (
        <div className="modal-bg" onClick={() => setAddOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: 12 }}>Add driver</h2>
            <form onSubmit={addDriver} style={{ display: "grid", gap: 10 }}>
              <input placeholder="Driver full name" value={name} onChange={(e) => setName(e.target.value)} required />
              <input placeholder="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              <input placeholder="Driving licence number" value={licenceNo} onChange={(e) => setLicenceNo(e.target.value)} />
              <input placeholder="PSV badge number" value={badgeNo} onChange={(e) => setBadgeNo(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Add driver</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
