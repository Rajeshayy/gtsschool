require("./seed-supabase-account.cjs")("transport_admin").catch(error => { console.error(error.message); process.exitCode = 1; });
