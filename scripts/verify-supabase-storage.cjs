const assert = require("node:assert/strict");
const { createClient } = require("@supabase/supabase-js");
require("@next/env").loadEnvConfig(process.cwd(), true);

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  assert.equal(url, "https://tnhmhutsfnyczymmpqsj.supabase.co");
  assert.ok(process.env.SUPABASE_SECRET_KEY, "Set School_project's server secret key");
  const client = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const { data, error } = await client.rpc("portal_read_database");
  if (error) throw new Error(error.message);
  assert.ok(data.document.users.some(user => user.active && user.role === "admin"));
  assert.ok(Array.isArray(data.document.students));
  const key = `connection-check/${require("node:crypto").randomUUID()}`;
  const storage = client.storage.from("portal-documents");
  const bytes = Buffer.from("Portal Supabase storage verification");
  const upload = await storage.upload(key, bytes);
  if (upload.error) throw new Error(upload.error.message);
  try {
    const download = await storage.download(key);
    if (download.error) throw new Error(download.error.message);
    assert.deepEqual(Buffer.from(await download.data.arrayBuffer()), bytes);
  } finally {
    const removal = await storage.remove([key]);
    if (removal.error) throw new Error(removal.error.message);
  }
  console.log(JSON.stringify({ connected: true, users: data.document.users.length, students: data.document.students.length, documentRoundTrip: true }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
