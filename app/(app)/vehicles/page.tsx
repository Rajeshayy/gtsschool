"use client";
import { useCallback, useEffect, useState } from "react";
import type { DriverRecord, RouteRecord, VehicleRecord } from "@/lib/db/types";

export default function VehiclesPage() {
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [addOpen, setAddOpen] = useState(false);

  const [regNo, setRegNo] = useState("");
  const [type, setType] = useState<"Bus" | "Tempo Traveller" | "Van">("Bus");
  const [ownership, setOwnership] = useState<"Owned" | "Hire">("Owned");
  const [seats, setSeats] = useState("40");
  const [attendant, setAttendant] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setVehicles(json.vehicles || []);
      setDrivers(json.drivers || []);
      setRoutes(json.routes || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addVehicle(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_vehicle", regNo, type, ownership, seatsPermitted: Number(seats), attendant }),
    });
    if (res.ok) {
      setAddOpen(false);
      setRegNo("");
      await load();
    }
  }

  async function toggleWorkshop(vehicleId: string) {
    await fetch("/api/fleet", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_workshop", vehicleId }),
    });
    await load();
  }

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h1>Buses &amp; vans</h1>
          <p className="sub">{vehicles.length} fleet vehicles · permitted seating, assigned drivers, attendants &amp; workshop status</p>
        </div>
        <button type="button" className="btn pri" onClick={() => setAddOpen(true)}>+ Add bus</button>
      </div>

      <section className="panel">
        <table>
          <thead>
            <tr><th>Bus</th><th>Type</th><th>Seats</th><th>Route</th><th>Driver</th><th>Attendant</th><th>Odometer</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {vehicles.map((v) => {
              const drv = drivers.find((d) => d.id === v.driverId);
              const rt = routes.find((r) => r.vehicleId === v.id);
              return (
                <tr key={v.id}>
                  <td><span className="plate">{v.regNo}</span></td>
                  <td>{v.type} <span className="muted">({v.ownership})</span></td>
                  <td><b>{v.seatsPermitted}</b></td>
                  <td>{rt?.name || <span className="muted">Spare</span>}</td>
                  <td>{drv?.name || "—"}</td>
                  <td>{v.attendant || "—"}</td>
                  <td>{v.odo.toLocaleString("en-IN")} km</td>
                  <td>{v.inWorkshop ? <span className="chip bad">In workshop</span> : <span className="chip ok">Active</span>}</td>
                  <td>
                    <button type="button" className="btn sm" onClick={() => toggleWorkshop(v.id)}>
                      {v.inWorkshop ? "Return from workshop" : "Send to workshop"}
                    </button>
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
            <h2 style={{ marginBottom: 12 }}>Add bus / van</h2>
            <form onSubmit={addVehicle} style={{ display: "grid", gap: 10 }}>
              <input placeholder="Registration number (e.g. TS 09 UA 1234)" value={regNo} onChange={(e) => setRegNo(e.target.value)} required />
              <select value={type} onChange={(e) => setType(e.target.value as "Bus" | "Tempo Traveller" | "Van")}>
                <option value="Bus">Bus</option>
                <option value="Tempo Traveller">Tempo Traveller</option>
                <option value="Van">Van</option>
              </select>
              <select value={ownership} onChange={(e) => setOwnership(e.target.value as "Owned" | "Hire")}>
                <option value="Owned">Owned</option>
                <option value="Hire">Hire</option>
              </select>
              <input type="number" placeholder="Seats permitted" value={seats} onChange={(e) => setSeats(e.target.value)} required />
              <input placeholder="Lady attendant name" value={attendant} onChange={(e) => setAttendant(e.target.value)} />
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
                <button type="submit" className="btn pri">Add vehicle</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
