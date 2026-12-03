import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity, readDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const category = (req.nextUrl.searchParams.get("category") || "all").toLowerCase();

  const notifications = [...(db.notifications || [])]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .filter((n) => category === "all" || n.category.toLowerCase() === category);

  const alerts = [...db.alerts]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((a) => {
      const veh = db.vehicles.find((v) => v.id === a.vehicleId);
      const rt = db.routes.find((r) => r.id === a.routeId);
      return {
        ...a,
        vehicleRegNo: veh?.regNo || null,
        routeName: rt?.name || null,
      };
    });

  const unreadCount = (db.notifications || []).filter((n) => !n.read).length;
  const openAlertsCount = db.alerts.filter((a) => !a.acked_at).length;

  return jsonOk(req, {
    notifications,
    alerts,
    unreadCount,
    openAlertsCount,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));

  const res = (await mutateDb((db) => {
    if (!db.notifications) db.notifications = [];

    if (body.markAllRead) {
      db.notifications.forEach((n) => {
        n.read = true;
      });
      return { updated: true, unreadCount: 0 };
    }

    if (body.id) {
      const item = db.notifications.find((n) => n.id === String(body.id));
      if (!item) return { error: "Notification not found", status: 404 };
      item.read = body.read !== undefined ? Boolean(body.read) : true;
      return {
        notification: item,
        unreadCount: db.notifications.filter((n) => !n.read).length,
      };
    }

    if (body.alertId) {
      const alert = db.alerts.find((a) => a.id === String(body.alertId));
      if (!alert) return { error: "Alert not found", status: 404 };
      alert.acked_at = body.ack === false ? null : new Date().toISOString();
      pushActivity(db, {
        type: "system",
        title: "System alert acknowledged",
        description: alert.message,
        actor: auth.user.fullName,
      });
      return {
        alert,
        unreadCount: db.notifications.filter((n) => !n.read).length,
      };
    }

    return { error: "Provide id, markAllRead, or alertId.", status: 400 };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, res);
}
