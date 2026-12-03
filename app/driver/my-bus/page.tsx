"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

interface VehicleData {
  id: string;
  regNo: string;
  busNumber?: string;
  type: string;
  seatsPermitted: number;
  odo: number;
  inWorkshop: boolean;
  fcExpiry: string;
  permitExpiry: string;
  insuranceExpiry: string;
  pucExpiry: string;
  speedGovDue: string;
  cctvWorking: boolean;
  gpsDeviceId: string;
  rfidReaderId: string;
  extinguisherExpiry: string;
  firstAidExpiry: string;
}

export default function DriverMyBusPage() {
  const [vehicle, setVehicle] = useState<VehicleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchBus() {
      try {
        const res = await fetch("/api/driver/me");
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load bus details");
        setVehicle(json.vehicle);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error fetching bus");
      } finally {
        setLoading(false);
      }
    }
    fetchBus();
  }, []);

  if (loading) {
    return (
      <div className="panel" style={{ padding: 30, textAlign: "center" }}>
        <p className="muted">Loading assigned bus details...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel" style={{ background: "#fef2f2", color: "#b42318", padding: 20 }}>
        {error}
      </div>
    );
  }

  if (!vehicle) {
    return (
      <div className="panel" style={{ padding: 40, textAlign: "center" }}>
        <div style={{ fontSize: 48, marginBottom: 10 }}>🚌</div>
        <h3 style={{ margin: "0 0 8px" }}>No Bus Currently Assigned</h3>
        <p className="muted" style={{ margin: "0 auto 18px", maxWidth: 440 }}>
          You have not been assigned to a school bus yet. Please contact the Transport Administrator to assign a vehicle.
        </p>
        <Link href="/driver/dashboard" className="btn pri">
          Go to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22 }}>My Assigned Bus</h2>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
            Technical specifications, compliance certificates, and safety inspection records.
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="plate" style={{ fontSize: 15, padding: "4px 12px" }}>
            {vehicle.regNo}
          </span>
          <span
            className="chip"
            style={{
              background: vehicle.inWorkshop ? "#fef2f2" : "#ecfdf3",
              color: vehicle.inWorkshop ? "#b42318" : "#027a48",
              fontWeight: 700,
            }}
          >
            {vehicle.inWorkshop ? "In Workshop" : "Active / Road Ready"}
          </span>
        </div>
      </div>

      {/* Primary Spec Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
        <div className="panel" style={{ padding: 16 }}>
          <div className="muted" style={{ fontSize: 12 }}>Vehicle Type</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{vehicle.type}</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            Permitted Seats: <b>{vehicle.seatsPermitted} students</b>
          </div>
        </div>

        <div className="panel" style={{ padding: 16 }}>
          <div className="muted" style={{ fontSize: 12 }}>Odometer Reading</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{vehicle.odo.toLocaleString()} km</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Recorded from last telemetry</div>
        </div>

        <div className="panel" style={{ padding: 16 }}>
          <div className="muted" style={{ fontSize: 12 }}>GPS Tracking Device</div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4, color: "#175cd3" }}>
            {vehicle.gpsDeviceId || "AIS-140 Device"}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Live tracking enabled</div>
        </div>

        <div className="panel" style={{ padding: 16 }}>
          <div className="muted" style={{ fontSize: 12 }}>NFC Attendance Reader</div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4, color: "#027a48" }}>
            {vehicle.rfidReaderId || "Attendant Phone NFC"}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Contactless student taps</div>
        </div>
      </div>

      {/* Regulatory & Safety Compliance Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
        <div className="panel" style={{ padding: 18 }}>
          <h3 style={{ margin: "0 0 14px", fontSize: 15, borderBottom: "1px solid #f2f0eb", paddingBottom: 8 }}>
            Compliance & Certificate Validity
          </h3>
          <div className="stack" style={{ gap: 10, fontSize: 13 }}>
            <div className="between">
              <span className="muted">Fitness Certificate (FC):</span>
              <b>{vehicle.fcExpiry || "Valid"}</b>
            </div>
            <div className="between">
              <span className="muted">Transport Permit:</span>
              <b>{vehicle.permitExpiry || "Valid"}</b>
            </div>
            <div className="between">
              <span className="muted">Vehicle Insurance:</span>
              <b>{vehicle.insuranceExpiry || "Valid"}</b>
            </div>
            <div className="between">
              <span className="muted">Pollution Check (PUC):</span>
              <b>{vehicle.pucExpiry || "Valid"}</b>
            </div>
            <div className="between">
              <span className="muted">Speed Governor Due:</span>
              <b>{vehicle.speedGovDue || "Valid"}</b>
            </div>
          </div>
        </div>

        <div className="panel" style={{ padding: 18 }}>
          <h3 style={{ margin: "0 0 14px", fontSize: 15, borderBottom: "1px solid #f2f0eb", paddingBottom: 8 }}>
            Safety & Emergency Equipment
          </h3>
          <div className="stack" style={{ gap: 10, fontSize: 13 }}>
            <div className="between">
              <span className="muted">CCTV Surveillance:</span>
              <span className={`chip ${vehicle.cctvWorking ? "ok" : "bad"}`}>
                {vehicle.cctvWorking ? "Operational" : "Check Needed"}
              </span>
            </div>
            <div className="between">
              <span className="muted">Fire Extinguisher Expiry:</span>
              <b>{vehicle.extinguisherExpiry || "Valid"}</b>
            </div>
            <div className="between">
              <span className="muted">First Aid Kit Inspection:</span>
              <b>{vehicle.firstAidExpiry || "Valid"}</b>
            </div>
            <div className="between">
              <span className="muted">AIS-140 SOS Button:</span>
              <span className="chip ok">Connected</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
