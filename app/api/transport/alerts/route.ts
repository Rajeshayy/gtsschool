import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, readDb } from "@/lib/db";
import { TRANSPORT_ALLOWED_ROLES } from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const statusFilter = (req.nextUrl.searchParams.get("status") || "all").toLowerCase();
  const kindFilter = (req.nextUrl.searchParams.get("kind") || "all").toLowerCase();

  const alerts = [...db.alerts]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((a) => {
      const veh = db.vehicles.find((v) => v.id === a.vehicleId) || null;
      const rt = db.routes.find((r) => r.id === a.routeId) || null;
      const derivedStatus =
        a.status || (a.acked_at ? "Resolved" : "Open");
      return {
        ...a,
        status: derivedStatus,
        notes: a.notes || [],
        vehicleRegNo: veh?.regNo || null,
        routeName: rt?.name || null,
      };
    })
    .filter((a) => {
      if (statusFilter !== "all" && a.status.toLowerCase() !== statusFilter) return false;
      if (kindFilter !== "all" && a.kind.toLowerCase() !== kindFilter) return false;
      return true;
    });

  return jsonOk(req, {
    alerts,
    emergencyArchitectureNote:
      "SOS / Emergency alert ingestion supports hardware panic buttons via POST /api/tracking/location (panic: true) and driver app emergency reports. Live emergency dispatch integration activates automatically once hardware/driver feeds are connected.",
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const alertId = String(body.id || body.alertId || "").trim();
  if (!alertId) return jsonErr(req, "Alert id is required.");

  const res = (await mutateDb((db) => {
    const alert = db.alerts.find((a) => a.id === alertId);
    if (!alert) return { error: "Alert not found", status: 404 };

    const nowIso = new Date().toISOString();
    if (!Array.isArray(alert.notes)) alert.notes = [];

    if (typeof body.note === "string" && body.note.trim()) {
      alert.notes.push({
        at: nowIso,
        by: auth.user.fullName,
        text: body.note.trim(),
      });
    }

    if (body.status === "Resolved") {
      alert.status = "Resolved";
      alert.acked_at = alert.acked_at || nowIso;
      alert.resolvedAt = nowIso;
      alert.resolvedBy = auth.user.fullName;
      pushActivity(db, {
        type: "alert_updated",
        title: "Incident alert resolved",
        description: alert.message,
        actor: auth.user.fullName,
      });
    } else if (body.status === "Acknowledged") {
      alert.status = "Acknowledged";
      alert.acked_at = nowIso;
      pushActivity(db, {
        type: "alert_updated",
        title: "Incident alert acknowledged",
        description: alert.message,
        actor: auth.user.fullName,
      });
    }

    return { alert };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, { alert: res.alert, message: "Alert updated" });
}
