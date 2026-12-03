import type { NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { mutateDb, readDb } from "@/lib/db";
import { TRANSPORT_NOTIFICATION_CATEGORIES } from "@/lib/transport/helpers";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  const notifications = ((await readDb()).notifications || []).filter(n => auth.user.role === "admin" || TRANSPORT_NOTIFICATION_CATEGORIES.has(n.category));
  const response = jsonOk(req, { notifications, unreadCount: notifications.filter(n => !n.read).length });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  const body = await req.json().catch(() => null);
  if (!body || (!body.markAllRead && typeof body.id !== "string")) return jsonErr(req, "Provide a notification id.");
  const notifications = (await mutateDb(db => {
    const visible = (db.notifications || []).filter(n => auth.user.role === "admin" || TRANSPORT_NOTIFICATION_CATEGORIES.has(n.category));
    for (const item of visible) if (body.markAllRead || item.id === body.id) item.read = body.read !== false;
    return visible;
  }));
  return jsonOk(req, { notifications, unreadCount: notifications.filter(n => !n.read).length });
}
