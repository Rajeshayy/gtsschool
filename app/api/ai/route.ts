import { type NextRequest } from "next/server";
import crypto from "node:crypto";
import { getSessionUserFromRequest, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { addDaysIST, daysUntil, mutateDb, readDb, todayIST } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function normPhone(p?: string | null): string {
  return (p || "").replace(/\D/g, "").slice(-10);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUserFromRequest(req);
  if (!user) return jsonErr(req, "Authentication required", 401);

  const body = await req.json().catch(() => ({}));
  const query = String(body.query || "").trim();
  const lang = body.lang === "te" || body.lang === "hi" ? body.lang : "en";
  const today = todayIST();

  if (!query) return jsonErr(req, "Please enter a question.");

  const lower = query.toLowerCase();

  // Parent AI assistant (strictly privacy-scoped to own children, never discusses fees)
  if (user.role === "parent") {
    if (/fee|payment|paid|amount|rupee|rs\b|₹|charge|cost/i.test(lower)) {
      const msg =
        lang === "te"
          ? "ఫీజుల వివరాలు ఈ యాప్‌లో అందుబాటులో లేవు. దయచేసి పాఠశాల కార్యాలయాన్ని సంప్రదించండి."
          : lang === "hi"
          ? "फीस की जानकारी इस पोर्टल में उपलब्ध नहीं है। कृपया स्कूल कार्यालय से संपर्क करें।"
          : "Transport fees are out of scope in this portal. Please contact The Premia Academy school office for fee inquiries.";
      return jsonOk(req, { reply: msg });
    }

    const db = (await readDb());
    const up = normPhone(user.phone);
    const myKids = db.students.filter(
      (s) => s.active && (s.parentUserId === user.id || (up.length === 10 && normPhone(s.parentPhone) === up))
    );

    if (myKids.length === 0) {
      const msg =
        lang === "te"
          ? "మీ ఖాతాకు ఇంకా విద్యార్థి లింక్ కాలేదు. మీ రిజిస్టర్డ్ మొబైల్ నంబర్‌ను నమోదు చేసి లింక్ చేయండి."
          : lang === "hi"
          ? "आपके खाते से अभी कोई छात्र जुड़ा नहीं है। कृपया अपना पंजीकृत मोबाइल नंबर जोड़ें।"
          : "No child is linked to your account yet. Enter your registered parent mobile number on the dashboard to link your child first.";
      return jsonOk(req, { reply: msg });
    }

    const kid = myKids[0];
    const route = db.routes.find((r) => r.id === kid.routeId);
    const vehicle = db.vehicles.find((v) => v.id === route?.vehicleId);
    const driver = db.drivers.find((d) => d.id === vehicle?.driverId);
    const stopObj = route?.stops.find((s) => s.name === kid.stop);
    const runningTrip = db.trips.find((t) => t.date === today && t.routeId === route?.id && t.startedAt && !t.endedAt);

    // Handle "mark absent tomorrow" or "cancel absence"
    if (/cancel.*absen|cancel.*leave|will travel|coming/i.test(lower)) {
      let cancelled = 0;
      (await mutateDb((d) => {
        d.leaves.forEach((l) => {
          if (!l.cancelled && myKids.some((k) => k.id === l.studentId) && l.toDate >= today) {
            l.cancelled = true;
            cancelled++;
          }
        });
      }));
      const msg =
        cancelled > 0
          ? lang === "te"
            ? `${kid.name} గైర్హాజరు రద్దు చేయబడింది. డ్రైవర్ మళ్ళీ మీ స్టాప్‌లో ఆగుతారు.`
            : lang === "hi"
            ? `${kid.name} की अनुपस्थिति रद्द कर दी गई है। बस अब आपके स्टॉप पर रुकेगी।`
            : `Cancelled ${cancelled} upcoming absence request(s) for ${kid.name}. The driver will pick up as usual.`
          : "No upcoming absence requests found to cancel.";
      return jsonOk(req, { reply: msg, mutated: cancelled > 0 });
    }

    if (/mark.*absen|absent|leave|not coming|will pick up/i.test(lower)) {
      const targetDate = /today/i.test(lower) ? today : addDaysIST(today, 1);
      const isPickup = /pick ?up/i.test(lower);
      (await mutateDb((d) => {
        d.leaves.unshift({
          id: `lv-${crypto.randomUUID().slice(0, 8)}`,
          studentId: kid.id,
          fromDate: targetDate,
          toDate: targetDate,
          trips: isPickup ? "PM" : "both",
          kind: isPickup ? "parent_pickup" : "absent",
          reason: "Marked via GTS AI Assistant",
          createdBy: user.fullName,
          createdAt: new Date().toISOString(),
        });
      }));
      const msg =
        lang === "te"
          ? `${kid.name} కోసం ${targetDate} నాడు ${isPickup ? "పేరెంట్ పికప్" : "గైర్హాజరు"} నమోదు చేయబడింది ✓. డ్రైవర్ ట్రిప్ షీట్‌లో చూస్తారు.`
          : lang === "hi"
          ? `${kid.name} के लिए ${targetDate} को ${isPickup ? "पैरेंट पिकअप" : "अनुपस्थिति"} दर्ज हो गई है ✓। ड्राइवर को सूचित कर दिया गया है।`
          : `Done ✓ Marked ${kid.name} as ${isPickup ? "parent pickup (PM)" : "absent"} for ${targetDate}. Driver ${driver?.name || ""} will see this on the trip sheet.`;
      return jsonOk(req, { reply: msg, mutated: true });
    }

    if (/calendar|holiday|event|exam|sports/i.test(lower)) {
      const upcoming = db.calendar
        .filter((c) => c.date >= today)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 3);
      const list = upcoming.map((c) => `${c.date}: ${c.title} (${c.type}${c.time ? ` at ${c.time}` : ""})`).join(" · ");
      return jsonOk(req, {
        reply: upcoming.length ? `Upcoming school calendar: ${list}` : "No upcoming school holidays or events scheduled.",
      });
    }

    // Default bus/ETA status reply
    const statusText = runningTrip
      ? `Bus ${vehicle?.regNo || ""} (${route?.name || ""}) is currently running its ${runningTrip.shift} trip. Driver: ${driver?.name || "Assigned"} (${driver?.phone || ""}). Scheduled stop ${kid.stop}: ${runningTrip.shift === "AM" ? stopObj?.time : stopObj?.pmTime || "15:45"}.`
      : `Bus ${vehicle?.regNo || ""} (${route?.name || ""}) has not started its active trip right now. Scheduled morning pickup at ${kid.stop}: ${stopObj?.time || "07:10"}. Driver: ${driver?.name || "Assigned"} (${driver?.phone || ""}).`;

    const localized =
      lang === "te"
        ? `${kid.name}: ${runningTrip ? "బస్సు ప్రస్తుతం ప్రయాణంలో ఉంది" : "బస్సు ఇంకా ప్రారంభం కాలేదు"}. బస్సు ${vehicle?.regNo || ""}, డ్రైవర్ ${driver?.name || ""}. మీ స్టాప్ ${kid.stop} (${stopObj?.time || "07:10"}).`
        : lang === "hi"
        ? `${kid.name}: ${runningTrip ? "बस अभी चल रही है" : "बस अभी शुरू नहीं हुई है"}। बस ${vehicle?.regNo || ""}, ड्राइवर ${driver?.name || ""}। आपका स्टॉप ${kid.stop} (${stopObj?.time || "07:10"})।`
        : statusText;

    return jsonOk(req, { reply: localized });
  }

  // Staff Copilot (Admin & Transport Manager)
  if (user.role !== "admin" && user.role !== "ops") {
    return jsonErr(req, "AI Copilot is available for school/transport staff and parents.", 403);
  }

  const db = (await readDb());
  const openAlerts = db.alerts.filter((a) => !a.acked_at);
  const expiredDocs = db.vehicles.filter((v) => daysUntil(v.fcExpiry) < 0 || daysUntil(v.permitExpiry) < 0);
  const openComplaints = db.complaints.filter((c) => c.status !== "Resolved");
  const blockedChecks = db.checks.filter(
    (c) => c.date === today && Object.entries(c.items).some(([k, val]) => val === "fail" && ["brakes", "tyres", "doors", "governor", "attendant", "fit"].includes(k))
  );
  const workshopBuses = db.vehicles.filter((v) => v.inWorkshop);

  if (/draft.*notice|notice|message/i.test(lower)) {
    const cal = db.calendar.find((c) => c.date >= today);
    return jsonOk(req, {
      reply: `Here is a ready-to-send notice draft:\n\n"Dear Parents, ${
        cal
          ? `${cal.title} is scheduled on ${cal.date}${cal.noTransport ? " — there will be no school bus service on that day" : cal.time ? ` with revised bus timing at ${cal.time}` : ""}.`
          : "Please ensure students arrive at their designated pickup stop 5 minutes before scheduled time."
      } For assistance, contact GTS Transport Office."`,
    });
  }

  const lines = [
    `Today's Operations Briefing (${today}):`,
    `• Fleet: ${db.vehicles.length} buses (${workshopBuses.length} in workshop: ${workshopBuses.map((v) => v.regNo).join(", ") || "none"}).`,
    `• Safety & Pre-trip: ${blockedChecks.length} blocked bus(es) from critical pre-trip check failures.`,
    `• Compliance: ${expiredDocs.length} bus(es) with expired Fitness/Permit (${expiredDocs.map((v) => v.regNo).join(", ") || "none"}).`,
    `• Open Alerts: ${openAlerts.length} (${openAlerts.filter((a) => a.severity === 0).length} critical).`,
    `• Complaints: ${openComplaints.length} open/in-progress (${openComplaints.filter((c) => c.severity === "High").length} high severity).`,
    `• Priority Action: ${
      workshopBuses.length > 0
        ? `Assign a substitute bus for ${workshopBuses[0].regNo} immediately.`
        : expiredDocs.length > 0
        ? `Renew expired FC/Permit documents for ${expiredDocs[0].regNo}.`
        : "All routes operating normally."
    }`,
  ];

  return jsonOk(req, { reply: lines.join("\n") });
}
