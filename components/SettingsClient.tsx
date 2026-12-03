"use client";
import { useState } from "react";
import type { SchoolConfig } from "@/lib/db/types";

export function SettingsClient({ initialSchool }: { initialSchool: SchoolConfig }) {
  const [school, setSchool] = useState<SchoolConfig>(initialSchool);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: school.name,
          area: school.area,
          address: school.address,
          contactName: school.contactName,
          contactPhone: school.contactPhone,
          startTime: school.startTime,
          endTime: school.endTime,
          thresholds: school.thresholds,
        }),
      });
      const json = await res.json();
      setToast(res.ok ? json.message : json.error || "Failed to save settings");
      setTimeout(() => setToast(null), 3500);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <h1>School profile &amp; settings</h1>
      <p className="sub">School Admin only · school timings, coordinator contact &amp; safety alert thresholds</p>

      <form onSubmit={save}>
        <section className="panel" style={{ marginTop: 14 }}>
          <h2 style={{ marginBottom: 12 }}>School profile</h2>
          <div className="grid">
            <label>
              <div className="muted" style={{ fontSize: 12 }}>School name</div>
              <input value={school.name} onChange={(e) => setSchool({ ...school, name: e.target.value })} required style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Area / Locality</div>
              <input value={school.area} onChange={(e) => setSchool({ ...school, area: e.target.value })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>School start time</div>
              <input type="time" value={school.startTime} onChange={(e) => setSchool({ ...school, startTime: e.target.value })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>School end time</div>
              <input type="time" value={school.endTime} onChange={(e) => setSchool({ ...school, endTime: e.target.value })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Coordinator name</div>
              <input value={school.contactName} onChange={(e) => setSchool({ ...school, contactName: e.target.value })} style={{ width: "100%" }} />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Coordinator phone</div>
              <input value={school.contactPhone} onChange={(e) => setSchool({ ...school, contactPhone: e.target.value })} style={{ width: "100%" }} />
            </label>
          </div>
          <label style={{ display: "block", marginTop: 12 }}>
            <div className="muted" style={{ fontSize: 12 }}>Address</div>
            <input value={school.address} onChange={(e) => setSchool({ ...school, address: e.target.value })} style={{ width: "100%" }} />
          </label>
        </section>

        <section className="panel">
          <h2 style={{ marginBottom: 12 }}>Alert thresholds</h2>
          <div className="grid">
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Overspeed limit (km/h)</div>
              <input
                type="number"
                value={school.thresholds.overspeedKmh}
                onChange={(e) => setSchool({ ...school, thresholds: { ...school.thresholds, overspeedKmh: Number(e.target.value) } })}
                style={{ width: "100%" }}
              />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Unscheduled stop alert (min)</div>
              <input
                type="number"
                value={school.thresholds.stopMinutes}
                onChange={(e) => setSchool({ ...school, thresholds: { ...school.thresholds, stopMinutes: Number(e.target.value) } })}
                style={{ width: "100%" }}
              />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>GPS device offline threshold (min)</div>
              <input
                type="number"
                value={school.thresholds.offlineMinutes}
                onChange={(e) => setSchool({ ...school, thresholds: { ...school.thresholds, offlineMinutes: Number(e.target.value) } })}
                style={{ width: "100%" }}
              />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Late pickup threshold (min)</div>
              <input
                type="number"
                value={school.thresholds.latePickupMin}
                onChange={(e) => setSchool({ ...school, thresholds: { ...school.thresholds, latePickupMin: Number(e.target.value) } })}
                style={{ width: "100%" }}
              />
            </label>
            <label>
              <div className="muted" style={{ fontSize: 12 }}>Late drop threshold (min)</div>
              <input
                type="number"
                value={school.thresholds.lateDropMin}
                onChange={(e) => setSchool({ ...school, thresholds: { ...school.thresholds, lateDropMin: Number(e.target.value) } })}
                style={{ width: "100%" }}
              />
            </label>
          </div>
        </section>

        <button type="submit" className="btn pri" disabled={saving}>
          {saving ? "Saving…" : "Save school settings"}
        </button>
      </form>

      {toast && (
        <div style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", background: "var(--navy)", color: "#fff", padding: "10px 18px", borderRadius: 10, zIndex: 50 }}>
          {toast}
        </div>
      )}
    </>
  );
}
