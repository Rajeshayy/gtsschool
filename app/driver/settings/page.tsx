"use client";
import { useState } from "react";

export default function DriverSettingsPage() {
  const [voiceGuidance, setVoiceGuidance] = useState(true);
  const [audioBeep, setAudioBeep] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setNotice("Driver preferences saved successfully.");
    setTimeout(() => setNotice(null), 3000);
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 22 }}>Driver Portal Settings</h2>
        <p className="muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
          Audio alerts, voice announcements, and emergency helpdesk directory.
        </p>
      </div>

      {notice && (
        <div className="panel" style={{ background: "#ecfdf3", color: "#065f46", padding: 14 }}>
          {notice}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 18 }}>
        <div className="panel" style={{ padding: 20 }}>
          <h3 style={{ margin: "0 0 14px", fontSize: 16 }}>Trip & Navigation Preferences</h3>
          <form onSubmit={handleSave} className="stack" style={{ gap: 14 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={voiceGuidance}
                onChange={(e) => setVoiceGuidance(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <div>
                <b>Voice Guidance for Stops</b>
                <div className="muted" style={{ fontSize: 12 }}>
                  Read student boarding stops aloud when approaching
                </div>
              </div>
            </label>

            <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={audioBeep}
                onChange={(e) => setAudioBeep(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <div>
                <b>NFC Tap Audio Confirmation</b>
                <div className="muted" style={{ fontSize: 12 }}>
                  Play audible tone when student taps NFC card on reader
                </div>
              </div>
            </label>

            <button type="submit" className="btn pri" style={{ marginTop: 10 }}>
              Save Preferences
            </button>
          </form>
        </div>

        <div className="panel" style={{ padding: 20 }}>
          <h3 style={{ margin: "0 0 14px", fontSize: 16 }}>Emergency Helpdesk Directory</h3>
          <div className="stack" style={{ gap: 12, fontSize: 13.5 }}>
            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <div>
                <b>GTS Transport Operations Desk</b>
                <div className="muted" style={{ fontSize: 12 }}>PV SH Prasad, Designated Partner</div>
              </div>
              <a href="tel:+919100129349" className="btn sm">
                Call +91 91001 29349
              </a>
            </div>

            <div className="between" style={{ borderBottom: "1px solid #f2f0eb", paddingBottom: 6 }}>
              <div>
                <b>Premia Transport Coordinator</b>
                <div className="muted" style={{ fontSize: 12 }}>Attapur Campus Office</div>
              </div>
              <a href="tel:+914023456789" className="btn sm">
                Call Transport Office
              </a>
            </div>

            <div className="between">
              <div>
                <b>Emergency Police Helpline</b>
                <div className="muted" style={{ fontSize: 12 }}>Telangana State Police Control</div>
              </div>
              <a href="tel:100" className="btn sm danger">
                Dial 100
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
