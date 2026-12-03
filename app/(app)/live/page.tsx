"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { RouteRecord, TripRecord, VehicleRecord } from "@/lib/db/types";
import { RouteMapSvg } from "@/components/RouteMapSvg";

export default function LiveMapPage() {
  const [shift, setShift] = useState<"AM" | "PM">("PM");
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [trips, setTrips] = useState<TripRecord[]>([]);

  const [today, setToday] = useState("");

  useEffect(() => {
    fetch("/api/portal", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setRoutes(d.routes || []);
        setVehicles(d.vehicles || []);
        setTrips(d.trips || []);

        setToday(d.today || "");
      });
  }, []);

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div>
          <h2>Trip progress by shift</h2>
          <p className="sub">Route diagrams show the stop sequence.</p>
        </div>
        <div className="seg">
          <button type="button" aria-pressed={shift === "AM"} onClick={() => setShift("AM")}>Morning pickup</button>
          <button type="button" aria-pressed={shift === "PM"} onClick={() => setShift("PM")}>Afternoon drop</button>
        </div>
      </div>

      <div className="grid">
        {routes.filter(route => route.active !== false).map((r) => {
          const v = vehicles.find((x) => x.id === r.vehicleId) ?? vehicles.find((x) => x.routeId === r.id);
          const trip = trips.find((t) => t.date === today && t.routeId === r.id && t.shift === shift);

          const status = !trip ? "idle" : trip.endedAt ? "ended" : "running";

          return (
            <section key={r.id} className="panel">
              <div className="row between" style={{ marginBottom: 10 }}>
                <div className="row">
                  {v && <span className="plate">{v.regNo}</span>}
                  <b>{r.name}</b>
                </div>
                <div className="row">
                  {status === "running" ? (
                    <span className="chip live">Running</span>
                  ) : status === "ended" ? (
                    <span className="chip ok">Completed</span>
                  ) : (
                    <span className="chip">Not started</span>
                  )}
                </div>
              </div>

              <RouteMapSvg
                stops={r.stops}
                busRegNo={v?.regNo}
                shift={shift}
                tripStatus={status}


              />

              <div className="row between" style={{ marginTop: 10 }}>
                <div className="row">
                  <Link className="btn sm" href="/notices">Message parents</Link>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
