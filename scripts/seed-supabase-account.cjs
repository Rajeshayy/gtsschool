const { randomBytes, randomUUID, scryptSync } = require("node:crypto");
const { createClient } = require("@supabase/supabase-js");
require("@next/env").loadEnvConfig(process.cwd(), true);

module.exports = async function seedAccount(role) {
  const prefix = role === "admin" ? "DEV_ADMIN" : "DEV_TRANSPORT_ADMIN";
  const email = (process.argv[2] || process.env[`${prefix}_EMAIL`] || "").trim().toLowerCase();
  const password = process.argv[3] || process.env[`${prefix}_PASSWORD`];
  const fullName = process.argv[4] || process.env[`${prefix}_NAME`] || (role === "admin" ? "Premia Admin" : "Premia Transport Admin");
  if (!email || !password || password.length < 12) throw new Error("Provide email and a password of at least 12 characters.");
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://tnhmhutsfnyczymmpqsj.supabase.co") throw new Error("Configure School_project.");
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const { data, error } = await client.rpc("portal_read_database");
  if (error) throw new Error(error.message);
  const document = data.document;
  const salt = randomBytes(16).toString("hex");
  const passwordHash = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
  const now = new Date().toISOString();
  const existing = document.users.find(user => user.email.toLowerCase() === email);
  if (existing) Object.assign(existing, { fullName, passwordHash, role, active: true, updatedAt: now });
  else document.users.push({ id: randomUUID(), schoolId: document.school.id, fullName, email, passwordHash, role, active: true, phone: null, vehicleId: null, createdAt: now, updatedAt: now });
  const saved = await client.rpc("portal_write_database", { p_document: document, p_expected_revision: data.revision });
  if (saved.error) throw new Error(saved.error.message);
  console.log(`Saved ${role} account in Supabase: ${email}`);
};
