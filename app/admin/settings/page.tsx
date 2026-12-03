"use client";
import { useEffect, useState, useCallback } from "react";

interface SettingsPayload {
  profile: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    phone: string;
  };
  school: {
    name: string;
    area: string;
    address: string;
    contactName: string;
    contactPhone: string;
    startTime: string;
    endTime: string;
    routingReq: {
      arriveMinutesBefore: number;
      maxRideMinutes: number;
      requireLadyAttendant: boolean;
    };
    thresholds: {
      overspeedKmh: number;
      stopMinutes: number;
      offlineMinutes: number;
      latePickupMin: number;
      lateDropMin: number;
    };
  };
}

export default function AdminSettingsPage() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/settings", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load settings");
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load settings");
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
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: {
            fullName: data.profile.fullName,
            phone: data.profile.phone,
          },
          school: data.school,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save settings");
      setNotice(json.message || "Settings saved");
      setData((prev) => (prev ? { ...prev, profile: json.profile, school: json.school } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/settings", {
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
    return <div className="panel">Loading Admin Settings...</div>;
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>Settings</h2>
        <p className="muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
          Manage Admin profile, Premia Academy school transport configuration, and password security.
        </p>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", borderColor: "#abefc6", color: "#065f46" }}>{notice}</div>}

      {data && (
        <form onSubmit={saveSettings} className="stack" style={{ gap: 16 }}>
          <div className="panel">
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Admin Profile</h3>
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
                <label>Phone Number</label>
                <input
                  value={data.profile.phone}
                  onChange={(e) =>
                    setData({ ...data, profile: { ...data.profile, phone: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Email Address</label>
                <input disabled value={data.profile.email} />
              </div>
              <div className="admin-field">
                <label>Role</label>
                <input disabled value="Administrator" />
              </div>
            </div>
          </div>

          <div className="panel">
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>School & Transport Configuration</h3>
            <div className="admin-form-grid">
              <div className="admin-field">
                <label>School Name</label>
                <input
                  required
                  value={data.school.name}
                  onChange={(e) =>
                    setData({ ...data, school: { ...data.school, name: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Campus Area</label>
                <input
                  value={data.school.area}
                  onChange={(e) =>
                    setData({ ...data, school: { ...data.school, area: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field full">
                <label>Campus Address</label>
                <input
                  value={data.school.address}
                  onChange={(e) =>
                    setData({ ...data, school: { ...data.school, address: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Transport Coordinator Name</label>
                <input
                  value={data.school.contactName}
                  onChange={(e) =>
                    setData({ ...data, school: { ...data.school, contactName: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Transport Helpdesk Phone</label>
                <input
                  value={data.school.contactPhone}
                  onChange={(e) =>
                    setData({ ...data, school: { ...data.school, contactPhone: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>School Start Time</label>
                <input
                  type="time"
                  value={data.school.startTime}
                  onChange={(e) =>
                    setData({ ...data, school: { ...data.school, startTime: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>School End Time</label>
                <input
                  type="time"
                  value={data.school.endTime}
                  onChange={(e) =>
                    setData({ ...data, school: { ...data.school, endTime: e.target.value } })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Overspeed Alert Threshold (km/h)</label>
                <input
                  type="number"
                  min={20}
                  max={80}
                  value={data.school.thresholds.overspeedKmh}
                  onChange={(e) =>
                    setData({
                      ...data,
                      school: {
                        ...data.school,
                        thresholds: { ...data.school.thresholds, overspeedKmh: Number(e.target.value) },
                      },
                    })
                  }
                />
              </div>
              <div className="admin-field">
                <label>Max Bus Ride Time (minutes)</label>
                <input
                  type="number"
                  min={15}
                  max={180}
                  value={data.school.routingReq.maxRideMinutes}
                  onChange={(e) =>
                    setData({
                      ...data,
                      school: {
                        ...data.school,
                        routingReq: { ...data.school.routingReq, maxRideMinutes: Number(e.target.value) },
                      },
                    })
                  }
                />
              </div>
              <div className="admin-field full">
                <label className="row" style={{ gap: 8 }}>
                  <input
                    type="checkbox"
                    style={{ width: "auto" }}
                    checked={data.school.routingReq.requireLadyAttendant}
                    onChange={(e) =>
                      setData({
                        ...data,
                        school: {
                          ...data.school,
                          routingReq: {
                            ...data.school.routingReq,
                            requireLadyAttendant: e.target.checked,
                          },
                        },
                      })
                    }
                  />
                  Require Lady Attendant on every active school bus
                </label>
              </div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 14 }}>
              <button type="submit" className="btn pri" disabled={saving}>
                {saving ? "Saving..." : "Save Profile & Transport Settings"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="panel">
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Change Admin Password</h3>
        <form onSubmit={changePassword} className="admin-form-grid">
          <div className="admin-field full">
            <label>Current Password *</label>
            <input
              type="password"
              required
              value={passwords.currentPassword}
              onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
            />
          </div>
          <div className="admin-field">
            <label>New Password *</label>
            <input
              type="password"
              required
              minLength={6}
              value={passwords.newPassword}
              onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
            />
          </div>
          <div className="admin-field">
            <label>Confirm New Password *</label>
            <input
              type="password"
              required
              minLength={6}
              value={passwords.confirmPassword}
              onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })}
            />
          </div>
          <div className="full row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
            <button type="submit" className="btn" disabled={saving}>
              Update Password
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
