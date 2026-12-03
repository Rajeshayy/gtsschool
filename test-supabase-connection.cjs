const { loadEnvConfig } = require("@next/env");
loadEnvConfig(__dirname, true);

async function testConnection() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const endpoint = new URL(url);
  if (endpoint.protocol !== "https:" || endpoint.origin !== url || !/^[a-z0-9]+\.supabase\.co$/.test(endpoint.hostname)) {
    throw new Error("Expected a Supabase HTTPS project URL without a trailing slash.");
  }
  if (!key) throw new Error("The Supabase publishable key is missing.");

  const response = await fetch(new URL("/auth/v1/settings", endpoint), {
    headers: { apikey: key },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Supabase returned HTTP " + response.status + ".");
  console.log("Supabase Auth API connection verified for " + endpoint.hostname + ".");
}

testConnection().catch(error => {
  console.error("Supabase connection check failed: " + (error.cause?.code || error.message));
  process.exitCode = 1;
});
