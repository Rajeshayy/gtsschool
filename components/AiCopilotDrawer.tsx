"use client";
import { useState } from "react";

interface AiMessage {
  role: "user" | "assistant";
  text: string;
}

export function AiCopilotDrawer({
  open,
  onClose,
  mode,
  lang = "en",
  onMutated,
}: {
  open: boolean;
  onClose: () => void;
  mode: "staff" | "parent";
  lang?: "en" | "te" | "hi";
  onMutated?: () => void;
}) {
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const chips =
    mode === "parent"
      ? [
          "Where is the bus now? When will it reach my stop?",
          "Mark absent tomorrow",
          "Cancel absence",
          "Upcoming school calendar events",
        ]
      : [
          "Give me today's briefing: what needs my attention first?",
          "Which buses have expired papers or failed checks?",
          "Draft a parent notice for tomorrow's calendar event",
        ];

  async function ask(q: string) {
    const trimmed = q.trim();
    if (!trimmed || busy) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setBusy(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, lang }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: data.reply || data.error || "Unable to get response." },
      ]);
      if (data.mutated && onMutated) onMutated();
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: "Network error contacting AI assistant." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, background: "rgba(10,20,40,.25)", zIndex: 44 }}
        onClick={onClose}
      />
      <aside className="ai-drawer" aria-label="GTS AI Assistant">
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "14px 18px",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <div className="row" style={{ gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                display: "grid",
                placeItems: "center",
                color: "#fff",
                fontWeight: 700,
                background: "conic-gradient(from 200deg, #4863AA, #C12C2E, #252422, #4863AA)",
              }}
            >
              AI
            </div>
            <div>
              <b style={{ display: "block", fontSize: 15 }}>
                {mode === "parent" ? "GTS AI helper" : "GTS AI copilot"}
              </b>
              <small className="muted">
                {mode === "parent"
                  ? "Knows only your child's bus · never discusses fees"
                  : "Live operational intelligence & notice drafting"}
              </small>
            </div>
          </div>
          <button className="btn sm" type="button" onClick={onClose}>
            ✕
          </button>
        </header>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
          {messages.length === 0 && (
            <div style={{ background: "var(--sunk)", padding: 12, borderRadius: 10, fontSize: 13.5 }}>
              <b>{mode === "parent" ? "Ask about your child's school bus" : "Operations Copilot"}</b>
              <p className="muted" style={{ margin: "4px 0 0" }}>
                {mode === "parent"
                  ? "Ask for bus ETA, mark or cancel an absence, or check upcoming holidays in English, Telugu, or Hindi."
                  : "Ask for a morning briefing, compliance risks, or draft notices for parents."}
              </p>
            </div>
          )}
          {messages.map((m, i) => (
            <div
              key={i}
              style={{
                padding: "10px 13px",
                borderRadius: 12,
                fontSize: 13.5,
                lineHeight: 1.5,
                maxWidth: "92%",
                whiteSpace: "pre-wrap",
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                background: m.role === "user" ? "var(--blue)" : "var(--sunk)",
                color: m.role === "user" ? "#fff" : "var(--ink)",
                border: m.role === "assistant" ? "1px solid var(--line)" : "none",
              }}
            >
              {m.text}
            </div>
          ))}
          {busy && <div className="muted" style={{ fontSize: 13 }}>Thinking…</div>}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "0 18px 12px" }}>
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => ask(c)}
              style={{
                textAlign: "left",
                border: "1px solid var(--line-2)",
                background: "var(--surface)",
                color: "var(--ink)",
                borderRadius: 10,
                padding: "7px 12px",
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              {c}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          style={{ display: "flex", gap: 8, padding: "12px 18px", borderTop: "1px solid var(--line)" }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={mode === "parent" ? "Ask about your child's bus…" : "Ask operations question…"}
            style={{ flex: 1 }}
          />
          <button className="btn pri" type="submit" disabled={busy}>
            Send
          </button>
        </form>
      </aside>
    </>
  );
}
