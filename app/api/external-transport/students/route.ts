import type { NextRequest } from "next/server";
import { listExternalTransportStudents, usesPostgresTransportDirectory } from "@/lib/supabase/transport-directory";
import { requireRole, jsonErr, jsonOk } from "@/lib/auth/session";
import { readDb } from "@/lib/db";
import { TRANSPORT_WORKSPACE_ROLES } from "@/lib/transport/workspace-access";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, TRANSPORT_WORKSPACE_ROLES);
  if (auth.error) return auth.error;
  if (usesPostgresTransportDirectory()) {
    try {
      const students = await listExternalTransportStudents(auth.user.id);
      const response = jsonOk(req, { students });
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch {
      return jsonErr(req, "The transport directory is temporarily unavailable.", 503);
    }
  }
  const db = (await readDb());
  const routes = new Map(db.routes.filter(r => r.schoolId === auth.user.schoolId).map(r => [r.id, r.name]));
  // Explicit projection: never serialize student records, contacts, stops or addresses.
  const students = db.students
    .filter(s => s.schoolId === auth.user.schoolId && s.active)
    .map(s => ({ name: s.name, cls: s.cls, route: s.routeId ? routes.get(s.routeId) || "Unassigned" : "Unassigned" }));
  const response = jsonOk(req, { students });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
