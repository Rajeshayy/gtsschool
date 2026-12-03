// One-time migration. Runtime code never reads these files.
const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createClient } = require("@supabase/supabase-js");
require("@next/env").loadEnvConfig(process.cwd(), true);

async function main() {
  if (!process.argv.includes("--migrate")) throw new Error("Run with --migrate to transfer local records and verify them.");
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "https://tnhmhutsfnyczymmpqsj.supabase.co");
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const source = path.resolve("data/premia.json");
  const original = await fs.readFile(source, "utf8");
  const local = JSON.parse(original);
  const read = async () => {
    const { data, error } = await client.rpc("portal_read_database");
    if (error) throw new Error(error.message);
    return data;
  };
  const hosted = await read();
  // Keep remote-only records; local records take precedence for matching IDs.
  const document = { ...hosted.document, ...local };
  for (const [key, records] of Object.entries(local)) {
    const remote = hosted.document[key];
    if (Array.isArray(records) && Array.isArray(remote)) {
      const localIds = new Set(records.filter(item => item?.id).map(item => item.id));
      const fingerprints = new Set(records.map(item => JSON.stringify(item)));
      document[key] = [...records, ...remote.filter(item => item?.id ? !localIds.has(item.id) : !fingerprints.has(JSON.stringify(item)))];
    } else if (records && remote && !Array.isArray(records) && typeof records === "object" && typeof remote === "object") {
      document[key] = { ...remote, ...records };
    }
  }
  const backup = path.resolve("data/backups", `supabase-cutover-${Date.now()}`);
  await fs.mkdir(backup, { recursive: true });
  await fs.writeFile(path.join(backup, "hosted-before.json"), JSON.stringify(hosted));
  await fs.writeFile(path.join(backup, "local-before.json"), original);
  const storage = client.storage.from("portal-documents");
  for (const folder of ["driver-documents", "external-transport-documents", "vehicle-documents", "vehicle-repair-bills"]) {
    const directory = path.resolve("data", folder);
    const files = await fs.readdir(directory, { withFileTypes: true }).catch(error => { if (error.code === "ENOENT") return []; throw error; });
    for (const file of files.filter(file => file.isFile())) {
      const bytes = await fs.readFile(path.join(directory, file.name));
      const key = `${folder}/${file.name}`;
      const existing = await storage.download(key);
      if (existing.error) {
        const upload = await storage.upload(key, bytes, { upsert: false });
        if (upload.error) throw new Error(upload.error.message);
      }
      const result = await storage.download(key);
      if (result.error) throw new Error(result.error.message);
      assert.deepEqual(Buffer.from(await result.data.arrayBuffer()), bytes, `Document mismatch: ${key}`);
    }
  }
  assert.equal(await fs.readFile(source, "utf8"), original, "Local records changed during migration; retry.");
  const saved = await client.rpc("portal_write_database", { p_document: document, p_expected_revision: hosted.revision });
  if (saved.error) throw new Error(saved.error.message);
  const verified = await read();
  assert.deepEqual(verified.document, document, "Hosted records do not match the migrated records.");
  console.log(JSON.stringify({ migrated: true, students: document.students.length, users: document.users.length,
    sourceChecksum: createHash("sha256").update(original).digest("hex"), backup }));
  // Remove the old runtime database only after full hosted verification.
  if (process.argv.includes("--remove-local")) {
    assert.equal(await fs.readFile(source, "utf8"), original, "Local records changed; refusing removal.");
    await fs.unlink(source);
    console.log("Removed data/premia.json; verified recovery copies remain in the ignored backup directory.");
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
