import { type NextRequest } from "next/server";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { corsPreflight } from "@/lib/auth/cors";
import { mutateDb } from "@/lib/db";

export async function OPTIONS(req: NextRequest) {
  return corsPreflight(req);
}

function normPhone(p: string): string {
  return p.replace(/\D/g, "").slice(-10);
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["parent", "admin"]);
  if (auth.error) return auth.error;

  const body = await req.json().catch(() => ({}));
  const phone = normPhone(String(body.phone || ""));
  if (phone.length !== 10) {
    return jsonErr(req, "Enter a valid 10-digit registered parent mobile number.");
  }

  const result = (await mutateDb((db) => {
    const matches = db.students.filter((s) => s.active && normPhone(s.parentPhone) === phone);
    if (matches.length === 0) {
      return { found: 0 };
    }

    const u = db.users.find((x) => x.id === auth.user.id);
    if (u) {
      u.phone = phone;
      u.updatedAt = new Date().toISOString();
    }
    matches.forEach((s) => {
      s.parentUserId = auth.user.id;
    });
    return { found: matches.length, names: matches.map((m) => m.name) };
  }));

  if (result.found === 0) {
    return jsonErr(
      req,
      "No active student record matched that mobile number. Please contact the school administrator.",
      404
    );
  }

  return jsonOk(req, {
    message: `Linked ${result.found} student(s): ${result.names?.join(", ")}`,
    linkedCount: result.found,
  });
}
