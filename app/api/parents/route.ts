import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { createUser, getUserByEmail, mutateDb, pushActivity, readDb } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function normPhone(p?: string | null): string {
  return (p || "").replace(/\D/g, "").slice(-10);
}

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const db = (await readDb());
  const parents = db.users
    .filter((u) => u.role === "parent")
    .map((u) => {
      const up = normPhone(u.phone);
      const linked = db.students.filter(
        (s) => s.parentUserId === u.id || (up.length === 10 && normPhone(s.parentPhone) === up)
      );
      return {
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        phone: u.phone ?? "",
        active: u.active,
        createdAt: u.createdAt,
        linkedStudents: linked.map((s) => ({ id: s.id, name: s.name, cls: s.cls, stop: s.stop })),
      };
    });

  return jsonOk(req, { parents });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const fullName = String(body.fullName || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "ParentPass123!");
  const phone = body.phone ? String(body.phone).trim() : null;
  const studentIds = Array.isArray(body.studentIds) ? body.studentIds.map(String) : [];

  if (!fullName || !email) {
    return jsonErr(req, "Full name and email are required.");
  }
  if ((await getUserByEmail(email))) {
    return jsonErr(req, "A user with this email already exists.", 409);
  }

  const user = (await createUser({
    fullName,
    email,
    passwordHash: hashPassword(password),
    role: "parent",
    phone,
  }));

  if (studentIds.length > 0) {
    (await mutateDb((db) => {
      db.students.forEach((s) => {
        if (studentIds.includes(s.id)) {
          s.parentUserId = user.id;
          s.parentName = user.fullName;
          if (phone) s.parentPhone = phone;
        }
      });
      pushActivity(db, {
        type: "parent_added",
        title: "Parent linked to students",
        description: `${user.fullName} linked to ${studentIds.length} student(s)`,
        actor: auth.user.fullName,
      });
    }));
  }

  return jsonOk(
    req,
    {
      parent: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone ?? "",
        active: user.active,
      },
      message: `Created parent account for ${user.fullName}`,
    },
    201
  );
}
