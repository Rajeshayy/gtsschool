"use client";
import { useEffect, useState } from "react";

interface DriverProfile {
  id: string;
  name: string;
  employeeId: string;
  email: string;
  phone: string;
  address: string;
  experience: string;
  licenceNo: string;
  licenceExpiry: string;
  badgeNo: string;
  availabilityStatus: string;
  active: boolean;
  schoolName: string;
}

export default function DriverProfilePage() {
  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [vehicle, setVehicle] = useState<{ regNo: string; type: string } | null>(null);
  const [route, setRoute] = useState<{ name: string; routeCode?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Editable fields
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [availabilityStatus, setAvailabilityStatus] = useState("Available");

  useEffect(() => {
    async function loadProfile() {
      try {
        const res = await fetch("/api/driver/me");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load profile");
        setProfile(json.driver);
        setVehicle(json.vehicle);
        setRoute(json.route);
        if (json.driver) {
          setPhone(json.driver.phone || "");
          setAddress(json.driver.address || "");
          setAvailabilityStatus(json.driver.availabilityStatus || "Available");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error loading profile");
      } finally {
        setLoading(false);
      }
    }
    loadProfile();
  }, []);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/driver/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, address, availabilityStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update profile");
      setNotice("Profile information updated successfully.");
      if (profile) {
        setProfile({ ...profile, phone, address, availabilityStatus });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="panel" style={{ padding: 24, textAlign: "center" }}>Loading driver profile...</div>;
  }

  if (!profile) {
    return (
      <div className="panel" style={{ background: "#fef2f2", color: "#b42318", padding: 20 }}>
        {error || "Driver profile not found."}
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 22 }}>Driver Profile & Credentials</h2>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
          Verified driver identity, license validity, system account details, and assignments.
        </p>
      </div>

      {error && <div className="panel" style={{ background: "#fef2f2", color: "#b42318", padding: 14 }}>{error}</div>}
      {notice && <div className="panel" style={{ background: "#ecfdf3", color: "#065f46", padding: 14 }}>{notice}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 18 }}>
        {/* Left Column: Official Profile */}
        <div className="panel" style={{ padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: "50%",
                background: "#4863aa",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                fontWeight: 700,
              }}
            >
              {profile.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18 }}>{profile.name}</h3>
              <div className="muted" style={{ fontSize: 12 }}>
                ID: <b style={{ color: "#4863aa" }}>{profile.employeeId}</b> · {profile.schoolName}
              </div>
            </div>
          </div>

          <div className="stack" style={{ gap: 12, fontSize: 13.5 }}>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <span className="muted">Login Email:</span>
              <b>{profile.email}</b>
            </div>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <span className="muted">User Role:</span>
              <span className="chip" style={{ background: "#eff8ff", color: "#175cd3", fontWeight: 700 }}>
                DRIVER
              </span>
            </div>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <span className="muted">Account Status:</span>
              <span className="chip ok" style={{ fontWeight: 700 }}>
                {profile.active ? "ACTIVE" : "INACTIVE"}
              </span>
            </div>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <span className="muted">Driving License #:</span>
              <b>{profile.licenceNo || "—"}</b>
            </div>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <span className="muted">License Expiry:</span>
              <b>{profile.licenceExpiry || "—"}</b>
            </div>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <span className="muted">Experience:</span>
              <b>{profile.experience || "5+ years"}</b>
            </div>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <span className="muted">Assigned Bus:</span>
              <b>{vehicle ? vehicle.regNo : "None"}</b>
            </div>
            <div className="between">
              <span className="muted">Assigned Route:</span>
              <b>{route ? route.name : "None"}</b>
            </div>
          </div>
        </div>

        {/* Right Column: Update Contact & Availability */}
        <div className="panel" style={{ padding: 20 }}>
          <h3 style={{ margin: "0 0 14px", fontSize: 16 }}>Update Contact & Status</h3>
          <form onSubmit={handleUpdate} className="stack" style={{ gap: 14 }}>
            <div>
              <label style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 500 }}>
                Contact Phone Number
              </label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #d9d6ce" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 500 }}>
                Residential Address
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #d9d6ce" }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 500 }}>
                Availability Status
              </label>
              <select
                value={availabilityStatus}
                onChange={(e) => setAvailabilityStatus(e.target.value)}
                style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #d9d6ce" }}
              >
                <option value="Available">Available for Trips</option>
                <option value="On Trip">On Active Trip</option>
                <option value="Off Duty">Off Duty</option>
              </select>
            </div>

            <button type="submit" className="btn pri" disabled={saving} style={{ marginTop: 8 }}>
              {saving ? "Saving Changes..." : "Save Profile Updates"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
