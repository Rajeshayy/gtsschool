import "server-only";
import { portalClient } from "./portal-database";

const bucket = "portal-documents";
export async function uploadPortalFile(key: string, bytes: Uint8Array) {
  const { error } = await portalClient().storage.from(bucket).upload(key, bytes, { upsert: false });
  if (error) throw new Error(`Supabase document upload failed: ${error.message}`);
}
export async function downloadPortalFile(key: string): Promise<Buffer> {
  const { data, error } = await portalClient().storage.from(bucket).download(key);
  if (error || !data) throw new Error("Supabase document download failed.");
  return Buffer.from(await data.arrayBuffer());
}
export async function removePortalFile(key: string) {
  const { error } = await portalClient().storage.from(bucket).remove([key]);
  if (error) throw new Error("Supabase document removal failed.");
}
