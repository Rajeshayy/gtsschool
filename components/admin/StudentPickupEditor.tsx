"use client";
import { useState, type FormEvent } from "react";
import type { StudentRouteOption } from "./StudentRouteEditor";
import { RouteMapSvg } from "@/components/RouteMapSvg";
import { routePickupNames } from "@/lib/transport/student-pickup";

export function StudentPickupEditor({ route, onCancel, onCreated, initialPosition }: {
  route: StudentRouteOption;
  onCancel: () => void;
  onCreated: (route: StudentRouteOption, pickupName: string) => void;
  initialPosition?: number | null;
}) {
  const [pickup, setPickup] = useState("");
  const [position, setPosition] = useState<number | null>(initialPosition ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (pickup && routePickupNames(route).includes(pickup)) { onCreated(route, pickup); return; }
    if (position === null) { setError("Click a point on the route line first."); return; }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/student-routes/${route.id}/pickups`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position }) });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Unable to save pickup point.");
      onCreated(data.route, data.pickup.name);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to save pickup point."); }
    finally { setSaving(false); }
  }
  return <div className="modal-bg"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-pickup-title" style={{ maxWidth: 580 }}>
    <h3 id="add-pickup-title">Add Pickup</h3>
    <p className="muted">Click anywhere on the route line, or select an existing pickup marker.</p>
    {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
    <form onSubmit={save} className="admin-form-grid">
      <div className="admin-field full" style={saving ? { pointerEvents: "none", opacity: 0.6 } : undefined}>
        <RouteMapSvg stops={route.stops} startName={route.startLocation || route.name} schoolName={route.endLocation || "Destination"} pickupPoints={route.pickupPoints} shift="AM" tripStatus="idle" myStop={pickup} selectedPosition={position}
          onSelectStop={name => { setPickup(name); setPosition(null); setError(""); }}
          onSelectRoutePosition={value => { setPosition(value); setPickup(""); setError(""); }}
          onInvalidSelection={() => setError("Click on the route line. Points outside the route cannot be selected.")} />
        <p aria-live="polite"><b>Selected Pickup:</b> {pickup || (position !== null ? `Point at ${Math.round(position * 100)}% along ${route.name}` : "Click on the route line to select")}</p>
        <small className="muted">Route schematic: this saves a position on the diagram, not a GPS location.</small>
      </div>
      <div className="full row" style={{ justifyContent: "flex-end", gap: 8 }}><button type="button" className="btn" disabled={saving} onClick={onCancel}>Back to Student</button><button className="btn pri" disabled={saving || (!pickup && position === null)}>{saving ? "Saving..." : "Save Pickup & Select"}</button></div>
    </form>
  </div></div>;
}
