const { createClient } = require("@supabase/supabase-js");
const { scryptSync, timingSafeEqual } = require("node:crypto");
const { loadEnvConfig } = require("@next/env");

async function checkProduction(directory = process.cwd()) {
  loadEnvConfig(directory, false);
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32 || /^(?:replace|change|example|your-|placeholder|premia.*local)/i.test(secret)) {
    throw new Error("Set SESSION_SECRET to a unique random value of at least 32 characters.");
  }
  if (process.env.AUTH_MODE !== "local") {
    throw new Error("Set AUTH_MODE=local for the portal's server-managed sessions.");
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (url !== "https://tnhmhutsfnyczymmpqsj.supabase.co" || !key) throw new Error("Configure School_project Supabase URL and server secret key.");
  const client = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await client.rpc("portal_read_database");
  if (error) throw new Error("Supabase connection failed: " + error.message);
  const database = data?.document;

  if (!database?.school?.id || !Array.isArray(database.users) ||
      !database.users.some(user => user?.active === true && user.role === "admin" && user.schoolId === database.school.id)) {
    throw new Error("Provision a valid school database with an active Super Admin.");
  }

  const developmentPasswords = [
    "AdminPassword123!", "TransportPassword123!", "DriverPassword123!",
    "ParentPassword123!", "OpsPassword123!", "SupervisorPassword123!",
  ];
  for (const user of database.users) {
    if (!user || user.active !== true) continue;
    const parts = typeof user.passwordHash === "string" ? user.passwordHash.split(":") : [];
    if (parts.length !== 2 || !/^[a-f0-9]{32}$/i.test(parts[0]) || !/^[a-f0-9]{128}$/i.test(parts[1])) {
      throw new Error("An active account has an invalid password hash.");
    }
    const hash = Buffer.from(parts[1], "hex");
    if (developmentPasswords.some(password => timingSafeEqual(scryptSync(password, parts[0], 64), hash))) {
      throw new Error("Replace development passwords or disable the affected accounts before starting production.");
    }
  }

  const options = [
    ["VEHICLE_DOCUMENT_EXTERNAL_SCHEDULER", "VEHICLE_DOCUMENT_CRON_SECRET"],
    ["MONTHLY_TRANSPORT_EXTERNAL_SCHEDULER", "MONTHLY_TRANSPORT_CRON_SECRET"],
  ];
  for (const [flag, key] of options) {
    if (process.env[flag] === "true" && (process.env[key]?.length ?? 0) < 32) {
      throw new Error(`Set ${key} to a unique random value of at least 32 characters when ${flag}=true.`);
    }
  }
}

if (require.main === module) {
  (async () => { try {
    await checkProduction();
    console.log("Production startup checks passed.");
  } catch (error) {
    console.error(`Production startup blocked. ${error.message}`);
    process.exitCode = 1;
  } })();
}
module.exports = { checkProduction };
