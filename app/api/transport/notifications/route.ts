import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, readDb } from "@/lib/db";
import {
  TRANSPORT_ALLOWED_ROLES,
  TRANSPORT_NOTIFICATION_CATEGORIES,
} from "@/lib/transport/helpers";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

/** Transport-scoped notifications only (excludes non-transport Super Admin events). */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const category = (req.nextUrl.searchParams.get("category") || "all").toLowerCase();

  const transportOnly = (db.notifications || [])
    .filter((n) => TRANSPORT_NOTIFICATION_CATEGORIES.has(n.category))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const notifications = transportOnly.filter(
    (n) => category === "all" || n.category.toLowerCase() === category
  );
  const unreadCount = transportOnly.filter((n) => !n.read).length;

  return jsonOk(req, { notifications, unreadCount });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, [...TRANSPORT_ALLOWED_ROLES]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));

  const res = (await mutateDb((db) => {
    if (!Array.isArray(db.notifications)) db.notifications = [];

    if (body.markAllRead) {
      db.notifications.forEach((n) => {
        if (TRANSPORT_NOTIFICATION_CATEGORIES.has(n.category)) {
          n.read = true;
        }
      });
      return { unreadCount: 0 };
    }

    if (body.id) {
      const n = db.notifications.find(
        (item) =>
          item.id === String(body.id) &&
          TRANSPORT_NOTIFICATION_CATEGORIES.has(item.category)
      );
      if (!n) return { error: "Notification not found", status: 404 };
      n.read = body.read !== undefined ? Boolean(body.read) : true;
      const unreadCount = db.notifications.filter(
        (x) => !x.read && TRANSPORT_NOTIFICATION_CATEGORIES.has(x.category)
      ).length;
      return { notification: n, unreadCount };
    }

    return { error: "Provide id or markAllRead.", status: 400 };
  }));

  if ("error" in res) return jsonErr(req, res.error || "Failed", res.status || 400);
  return jsonOk(req, res);
}
