"use client";
import { useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import type { StudentRouteOption } from "./StudentRouteEditor";
import { StudentPickupEditor } from "./StudentPickupEditor";
import { routePickupNames } from "@/lib/transport/student-pickup";
import { RouteMapSvg } from "@/components/RouteMapSvg";
import { studentColumns } from "@/lib/transport/student-import";

export interface StudentFormValues {
  studentCode: string;
  name: string;
  cls: string;
  section: string;
  parentName: string;
  parentPhone: string;
  routeId: string;
  pickupLocation: string;
  active: boolean;
}

export function StudentFormModal({ form, setForm, routes, editing, saving, onClose, onSubmit, showActive = true }: {
  form: StudentFormValues;
  setForm: Dispatch<SetStateAction<StudentFormValues>>;
  routes: { id: string; name: string }[];
  editing: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  showActive?: boolean;
}) {
  const [pickupPosition, setPickupPosition] = useState<number | null>(null);
  const [addingPickup, setAddingPickup] = useState(false);
  const [routeOptions, setRouteOptions] = useState<StudentRouteOption[]>([]);
  const [routeError, setRouteError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/student-routes", { cache: "no-store", signal: controller.signal })
      .then(async res => { const data = await res.json(); if (!res.ok) throw new Error(data.error || "Unable to load route maps."); setRouteOptions(data.routes || []); })
      .catch(err => { if (!controller.signal.aborted) setRouteError(err.message); });
    return () => controller.abort();
  }, []);
  const selectedRoute = routeOptions.find(route => route.id === form.routeId);
  if (addingPickup && selectedRoute) return <StudentPickupEditor route={selectedRoute} initialPosition={pickupPosition} onCancel={() => { setAddingPickup(false); setPickupPosition(null); }} onCreated={(route, pickupName) => {
    setRouteOptions(prev => prev.map(item => item.id === route.id ? route : item));
    setForm(prev => ({ ...prev, pickupLocation: pickupName }));
    setRouteError("");
    setAddingPickup(false);
    setPickupPosition(null);
  }} />;
  return (
        <div className="modal-bg" onClick={() => onClose()}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 580 }}>
            <div className="between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{editing ? "Edit Student" : "Add Student"}</h3>
              <button type="button" className="btn sm" onClick={() => onClose()}>✕</button>
            </div>
            <form onSubmit={event => {
              if (form.routeId && (!selectedRoute || !routePickupNames(selectedRoute).includes(form.pickupLocation))) {
                event.preventDefault();
                setRouteError("Select a pickup point from the selected route.");
                return;
              }
              onSubmit(event);
            }} className="admin-form-grid">
              <div className="admin-field">
                <label htmlFor="student-name">{studentColumns.name}</label>
                <input id="student-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="student-code">{studentColumns.studentCode}</label>
                <input id="student-code" value={form.studentCode} onChange={(e) => setForm({ ...form, studentCode: e.target.value })} placeholder="Auto-generated if blank" />
              </div>
              <div className="admin-field">
                <label htmlFor="student-class">{studentColumns.cls}</label>
                <input id="student-class" value={form.cls} onChange={(e) => setForm({ ...form, cls: e.target.value })} placeholder="Grade 5" />
              </div>
              <div className="admin-field">
                <label htmlFor="student-section">{studentColumns.section}</label>
                <input id="student-section" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="A" />
              </div>
              <div className="admin-field">
                <label htmlFor="student-parent-name">{studentColumns.parentName}</label>
                <input id="student-parent-name" required value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="student-parent-phone">{studentColumns.parentPhone}</label>
                <input id="student-parent-phone" type="tel" required value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />
              </div>
              <div className="admin-field">
                <label htmlFor="student-route">{studentColumns.route}</label>
                <select id="student-route" required={!editing} value={form.routeId} onChange={(e) => { setForm({ ...form, routeId: e.target.value, pickupLocation: "" }); }}>
                  <option value="" disabled={!editing}>{editing ? "-- Unassigned --" : "-- Select Route --"}</option>
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div className="admin-field">
                <label htmlFor="student-pickup">{studentColumns.stop}</label>
                <select id="student-pickup" value={form.pickupLocation} required={Boolean(form.routeId)} disabled={!selectedRoute} onChange={e => { if (e.target.value === "__add_pickup__") setAddingPickup(true); else { setForm({ ...form, pickupLocation: e.target.value }); setRouteError(""); } }}>
                  <option value="">{form.routeId ? "-- Select Pickup Point --" : "-- Select Route First --"}</option>
                  {selectedRoute && <option value="__add_pickup__">+ Add Pickup</option>}
                  {form.pickupLocation && !(selectedRoute && routePickupNames(selectedRoute).includes(form.pickupLocation)) && <option value={form.pickupLocation} disabled>Invalid pickup — select a route stop</option>}
                  {selectedRoute && routePickupNames(selectedRoute).map((name, index) => <option key={index} value={name}>{name}</option>)}
                </select>
                {selectedRoute && !routePickupNames(selectedRoute).length && <small>Choose + Add Pickup, then click on the route line to select a pickup point.</small>}
              </div>
              {routeError && <p className="full" role="alert">{routeError}</p>}
              {selectedRoute && <div className="admin-field full"><b>Route Map · {selectedRoute.name}</b><RouteMapSvg stops={selectedRoute.stops} startName={selectedRoute.startLocation || selectedRoute.name} pickupPoints={selectedRoute.pickupPoints} schoolName={selectedRoute.endLocation || "Destination"} shift="AM" tripStatus="idle" myStop={form.pickupLocation} onSelectStop={name => { setForm(prev => ({ ...prev, pickupLocation: name })); setRouteError(""); }} onSelectRoutePosition={position => { setPickupPosition(position); setAddingPickup(true); setRouteError(""); }} onInvalidSelection={() => setRouteError("Click on the route line or a pickup marker.")} /></div>}
              {showActive && <div className="admin-field full">
                <label className="row" style={{ gap: 8 }}>
                  <input type="checkbox" style={{ width: "auto" }} checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                  Transport Active
                </label>
              </div>}
              <div className="full row" style={{ justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => onClose()}>Cancel</button>
                <button type="submit" className="btn pri" disabled={saving}>
                  {saving ? "Saving..." : editing ? "Update Student" : "Add Student"}
                </button>
              </div>
            </form>
          </div>
        </div>
  );
}
