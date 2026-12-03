import { createHash } from "node:crypto";
import { daysUntil, mutateDb, readDb } from "../db";
import { documentKinds, VEHICLE_DOCUMENT_PATH } from "./vehicle-documents";

const reminderDays = new Set([30, 15, 7, 0]);

function settings() {
  const { RESEND_API_KEY, VEHICLE_DOCUMENT_EMAIL_FROM, VEHICLE_DOCUMENT_PORTAL_URL } = process.env;
  if (!RESEND_API_KEY || !VEHICLE_DOCUMENT_EMAIL_FROM || !VEHICLE_DOCUMENT_PORTAL_URL) return null;
  try {
    const url = new URL(VEHICLE_DOCUMENT_PORTAL_URL);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return { apiKey: RESEND_API_KEY, from: VEHICLE_DOCUMENT_EMAIL_FROM, origin: url.origin };
  } catch { return null; }
}

async function sendDueReminders(config: NonNullable<ReturnType<typeof settings>>) {
  let sent = 0;
  let failed = 0;
  const db = (await readDb());
  const vehicles = new Map(db.vehicles.map(vehicle => [vehicle.id, vehicle]));
  const reminders = db.vehicleDocumentReminders ?? {};
  const users = db.users.filter(user => user.active && ["admin", "transport_admin"].includes(user.role) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email.trim()));

  for (const document of db.vehicleDocuments ?? []) {
    if (document.replacedAt) continue;
    const days = daysUntil(document.expiryDate);
    const vehicle = vehicles.get(document.vehicleId);
    if (!vehicle || !reminderDays.has(days)) continue;
    const recipients = new Set(users.filter(user => user.schoolId === vehicle.schoolId).map(user => user.email.trim().toLowerCase()));
    for (const to of recipients) {
      const key = createHash("sha256").update(JSON.stringify([document.seriesId ?? document.id, document.expiryDate, days, to])).digest("hex");
      if (reminders[key]) continue;
      const latest = (await readDb());
      if (latest.vehicleDocumentReminders?.[key] ||
          !latest.vehicleDocuments?.some(item => item.id === document.id && !item.replacedAt) ||
          daysUntil(document.expiryDate) !== days) continue;
      const link = new URL(`${VEHICLE_DOCUMENT_PATH}/${encodeURIComponent(vehicle.id)}`, config.origin).href;
      const subject = `${vehicle.regNo} · ${documentKinds[document.kind].label} ${days ? `expires in ${days} days` : "expires today"}`;
      const message = [
        `Vehicle registration number: ${vehicle.regNo}`,
        `Document: ${documentKinds[document.kind].label} — ${document.name}`,
        `Expiry date: ${document.expiryDate}`,
        `Remaining days: ${days}`,
        `Vehicle record: ${link}`,
      ].join("\n");
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `vehicle-document/${key}` },
          body: JSON.stringify({ from: config.from, to: [to], subject, text: message }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
        const { id } = await response.json();
        if (typeof id !== "string" || !id) throw new Error("Email provider returned no delivery ID");
        (await mutateDb(current => {
          (current.vehicleDocumentReminders ??= {})[key] = { sentAt: new Date().toISOString(), providerId: id };
        }));
        sent++;
      } catch (error) {
        failed++;
        console.error("Vehicle document reminder failed", error instanceof Error ? error.message : "Unknown error");
      }
    }
  }
  return { configured: true, sent, failed };
}

let currentRun: ReturnType<typeof sendDueReminders> | undefined;

export async function runVehicleDocumentReminders() {
  const config = settings();
  if (!config) return { configured: false, sent: 0, failed: 0 };
  currentRun ??= sendDueReminders(config).finally(() => { currentRun = undefined; });
  return currentRun;
}

let timer: ReturnType<typeof setInterval> | undefined;

export function startVehicleDocumentReminders() {
  if (timer || !settings() || process.env.VEHICLE_DOCUMENT_EXTERNAL_SCHEDULER === "true") return;
  const run = async () => {
    void runVehicleDocumentReminders().catch(() => console.error("Unable to run vehicle document reminders."));
  };
  timer = setInterval(run, 60 * 60 * 1000);
  timer.unref();
  setImmediate(run).unref();
}
