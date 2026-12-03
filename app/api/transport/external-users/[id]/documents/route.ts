import { uploadPortalFile, downloadPortalFile, removePortalFile } from "@/lib/supabase/portal-storage";
import { NextResponse, type NextRequest } from "next/server";
import { requireRole, jsonErr } from "@/lib/auth/session";
import { readDb } from "@/lib/db";

export const runtime = "nodejs";
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(req, ["admin", "transport_admin"]);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const user = (await readDb()).users.find(u => u.id === id && u.role === "transport_supervisor" && u.schoolId === auth.user.schoolId);
  const document = user?.externalProfile?.documents.find(d => d.id === req.nextUrl.searchParams.get("document"));
  if (!document || !/^[a-f0-9-]{36}$/.test(document.id)) return jsonErr(req, "Document not found.", 404);
  try {
    const bytes = await downloadPortalFile(`external-transport-documents/${document.id}`);
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": document.mimeType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.name)}`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return jsonErr(req, "Document file unavailable.", 404); }
}
