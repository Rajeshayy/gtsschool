import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { DbSchema } from "@/lib/db/types";

let connectionReported = false;

export function portalClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (url !== "https://tnhmhutsfnyczymmpqsj.supabase.co" || !key) {
    throw new Error("Configure School_project Supabase URL and server secret key.");
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function readPortalDatabase(): Promise<{ document: DbSchema; revision: number }> {
  const { data, error } = await portalClient().rpc("portal_read_database");
  if (error) throw new Error(`Supabase database read failed: ${error.message}`);
  if (!data?.document?.users?.length || !data.document.school?.id || !Number.isSafeInteger(data.revision)) {
    throw new Error("Supabase returned an invalid portal database.");
  }
  if (!connectionReported) {
    console.info("[Supabase] Connected to School_project | Project ID: tnhmhutsfnyczymmpqsj");
    connectionReported = true;
  }
  return data;
}

export async function savePortalDatabase(document: DbSchema, revision: number): Promise<void> {
  const { error } = await portalClient().rpc("portal_write_database", {
    p_document: document, p_expected_revision: revision,
  });
  if (error) throw new Error(`Supabase database save failed: ${error.message}`);
}
