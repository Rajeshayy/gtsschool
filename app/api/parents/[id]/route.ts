import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb, pushActivity } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

export async function PUT(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));

  const res = (await mutateDb((db) => {
    const parent = db.users.find((u) => u.id === id && u.role === "parent");
    if (!parent) return null;

    if (typeof body.fullName === "string" && body.fullName.trim()) parent.fullName = body.fullName.trim();
    if (typeof body.email === "string" && body.email.trim()) parent.email = body.email.trim().toLowerCase();
    if (body.phone !== undefined) parent.phone = body.phone ? String(body.phone).trim() : null;
    if (body.active !== undefined) parent.active = Boolean(body.active);
    parent.updatedAt = new Date().toISOString();

    if (Array.isArray(body.studentIds)) {
      const targetIds = new Set(body.studentIds.map(String));
      db.students.forEach((s) => {
        if (targetIds.has(s.id)) {
          s.parentUserId = parent.id;
          s.parentName = parent.fullName;
          if (parent.phone) s.parentPhone = parent.phone;
        } else if (s.parentUserId === parent.id) {
          s.parentUserId = null;
        }
      });
    }

    pushActivity(db, {
      type: "user_updated",
      title: "Parent updated",
      description: `${parent.fullName} (${parent.active ? "Active" : "Inactive"})`,
      actor: auth.user.fullName,
    });

    return {
      id: parent.id,
      fullName: parent.fullName,
      email: parent.email,
      phone: parent.phone ?? "",
      active: parent.active,
    };
  }));

  if (!res) return jsonErr(req, "Parent account not found", 404);
  return jsonOk(req, { parent: res, message: `Updated parent ${res.fullName}` });
}
