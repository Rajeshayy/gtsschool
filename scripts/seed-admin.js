require("./seed-supabase-account.cjs")("admin").catch(error => { console.error(error.message); process.exitCode = 1; });
