"use client";
import { useState, type FormEvent } from "react";
import { RouteMapSvg } from "@/components/RouteMapSvg";

export interface StudentRouteOption {
  pickupPoints?: { id: string; name: string; position: number }[];
  id: string;
  name: string;
  startLocation?: string;
  endLocation?: string;
  stops: { name: string; time: string; pmTime: string; lat: number; lng: number }[];
}

export function StudentRouteEditor({ onCancel, onCreated, standalone = false }: {
  onCancel: () => void;
  onCreated: (route: StudentRouteOption) => void;
  standalone?: boolean;
}) {
  const [name, setName] = useState("");
  const [startLocation, setStartLocation] = useState("");
  const [endLocation, setEndLocation] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/student-routes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, startLocation, endLocation }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to create route.");
      onCreated(data.route);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create route.");
    } finally { setSaving(false); }
  }
  return (
    <div className="modal-bg">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-route-title" style={{ maxWidth: 650 }}>
        <h3 id="add-route-title">Add Route</h3>
        <p className="muted">Enter the route name, start location, and end location.</p>
        {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
        <form onSubmit={save} className="stack" style={{ gap: 12 }}>
          <label>Route Name *<input required disabled={saving} value={name} onChange={e => setName(e.target.value)} placeholder="Route name" /></label>
          <label>Start Location *<input required disabled={saving} value={startLocation} onChange={e => setStartLocation(e.target.value)} placeholder="Route starting point" /></label>
          <label>End Location *<input required disabled={saving} value={endLocation} onChange={e => setEndLocation(e.target.value)} placeholder="Route destination" /></label>
          {(startLocation.trim() || endLocation.trim()) && <div><b>Route Preview</b><RouteMapSvg stops={startLocation.trim() ? [{ name: startLocation.trim() }] : []} schoolName={endLocation.trim() || "Destination"} shift="AM" tripStatus="idle" /></div>}
          <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" disabled={saving} onClick={onCancel}>{standalone ? "Cancel" : "Back to Student"}</button>
            <button className="btn pri" disabled={saving}>{saving ? "Saving..." : standalone ? "Save Route" : "Save Route & Select"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
