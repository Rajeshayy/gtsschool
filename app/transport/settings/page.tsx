"use client";
import { useEffect, useState, useCallback } from "react";

interface SettingsData {
  profile: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    phone: string;
  };
  transportSettings: {
    departmentName: string;
    contactName: string;
    contactPhone: string;
    operatingStart: string;
    operatingEnd: string;
    notifyDelays: boolean;
    notifyGpsOffline: boolean;
    notifyMaintenance: boolean;
    notifyRouteChanges: boolean;
    notifyEmergency: boolean;
    defaultPreTripRequired: boolean;
    defaultMaxSpeedKmh: number;
    gpsStaleMinutes: number;
  };
}

export default function TransportSettingsPage() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/transport/settings", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load transport settings");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load transport settings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/transport/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: {
            fullName: data.profile.fullName,
            phone: data.profile.phone,
          },
          transportSettings: data.transportSettings,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save settings");
      setData(json);
      setNotice(json.message || "Transport settings saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function updatePassword(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/transport/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(passwords),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to change password");
      setNotice(json.message || "Password updated");
      setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to change password");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) {
    return <div className="panel">Loading Transport Settings...</div>;
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>Transport Department Settings</h2>
        <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
          Configure Transport Department hours, trip defaults, notification preferences, and your profile.
        </p>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      {data && (
        <form onSubmit={saveSettings} className="stack" style={{ gap: 16 }}>
          <div className="panel">
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Transport Department Profile &amp; Operating Hours</h3>
            <div className="admin-form-grid">
              <div className="admin-field full">
                <label>Department Name</label>
                <input
                  required
                  value={data.transportSettings.departmentName}
                  onChange={(e) =>
                    setData({
                      ...data,
                      transportSettings: { ...data.transportSettings, departmentName: e.target.value },
                    })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Desk Coordinator Name</label>
                <input
                  value={data.transportSettings.contactName}
                  onChange={(e) =>
                    setData({
                      ...data,
                      transportSettings: { ...data.transportSettings, contactName: e.target.value },
                    })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Transport Desk Phone</label>
                <input
                  value={data.transportSettings.contactPhone}
                  onChange={(e) =>
                    setData({
                      ...data,
                      transportSettings: { ...data.transportSettings, contactPhone: e.target.value },
                    })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Operating Start Time</label>
                <input
                  type="time"
                  value={data.transportSettings.operatingStart}
                  onChange={(e) =>
                    setData({
                      ...data,
                      transportSettings: { ...data.transportSettings, operatingStart: e.target.value },
                    })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Operating End Time</label>
                <input
                  type="time"
                  value={data.transportSettings.operatingEnd}
                  onChange={(e) =>
                    setData({
                      ...data,
                      transportSettings: { ...data.transportSettings, operatingEnd: e.target.value },
                    })
                  }
                />
              </div>
            </div>
          </div>

          <div className="panel">
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Default Trip &amp; Notification Preferences</h3>
            <div className="admin-form-grid">
              <div className="admin-field">
                <label>Default Max Bus Speed Alert (km/h)</label>
                <input
                  type="number"
                  min={20}
                  max={100}
                  value={data.transportSettings.defaultMaxSpeedKmh}
                  onChange={(e) =>
                    setData({
                      ...data,
                      transportSettings: { ...data.transportSettings, defaultMaxSpeedKmh: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <div className="admin-field">
                <label>GPS Connection Stale Timeout (minutes)</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={data.transportSettings.gpsStaleMinutes}
                  onChange={(e) =>
                    setData({
                      ...data,
                      transportSettings: { ...data.transportSettings, gpsStaleMinutes: Number(e.target.value) },
                    })
                  }
                />
              </div>
              <div className="admin-field full stack" style={{ gap: 8 }}>
                {[
                  { key: "defaultPreTripRequired", label: "Require 13-point safety pre-trip inspection before driver starts trip" },
                  { key: "notifyDelays", label: "Notify on trip delays" },
                  { key: "notifyGpsOffline", label: "Notify when bus GPS stream goes offline" },
                  { key: "notifyMaintenance", label: "Notify on bus Maintenance status changes" },
                  { key: "notifyRouteChanges", label: "Notify on route or schedule updates" },
                  { key: "notifyEmergency", label: "Notify immediately on Emergency / SOS alerts" },
                ].map((opt) => (
                  <label key={opt.key} className="row" style={{ gap: 8, fontWeight: 400 }}>
                    <input
                      type="checkbox"
                      style={{ width: "auto" }}
                      checked={Boolean(data.transportSettings[opt.key as keyof typeof data.transportSettings])}
                      onChange={(e) =>
                        setData({
                          ...data,
                          transportSettings: {
                            ...data.transportSettings,
                            [opt.key]: e.target.checked,
                          },
                        })
                      }
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="panel">
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>My Account Profile</h3>
            <div className="admin-form-grid">
              <div className="admin-field">
                <label>Full Name</label>
                <input
                  required
                  value={data.profile.fullName}
                  onChange={(e) =>
                    setData({ ...data, profile: { ...data.profile, fullName: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Phone</label>
                <input
                  value={data.profile.phone}
                  onChange={(e) =>
                    setData({ ...data, profile: { ...data.profile, phone: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Email</label>
                <input disabled value={data.profile.email} />
              </div>
              <div className="admin-field">
                <label>Role</label>
                <input disabled value={data.profile.role === "admin" ? "SUPER_ADMIN" : "TRANSPORT_ADMIN"} />
              </div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 14 }}>
              <button type="submit" className="btn pri" disabled={saving}>
                {saving ? "Saving..." : "Save Transport Settings"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="panel">
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Change Account Password</h3>
        <form onSubmit={updatePassword} className="admin-form-grid">
          <div className="admin-field full">
            <label>Current Password *</label>
            <input type="password" required value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>New Password *</label>
            <input type="password" required minLength={6} value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
          </div>
          <div className="admin-field">
            <label>Confirm New Password *</label>
            <input type="password" required minLength={6} value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} />
          </div>
          <div className="full row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
            <button type="submit" className="btn" disabled={saving}>Update Password</button>
          </div>
        </form>
      </div>
    </div>
  );
}
