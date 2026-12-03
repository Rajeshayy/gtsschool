# Vercel configuration for the current Supabase cutover

The portal is not ready for an all-Supabase production deployment. Account repository work is partial, several modules still use local JSON, and private files still use local disk. A successful build does not prove database or deployment acceptance.

In Vercel open the project, then Settings, Environment Variables. Add values to the intended environment. Use an isolated database for Preview writes. Environment changes require a new deployment to take effect. Official instructions are at https://vercel.com/docs/environment-variables.

| Variable | Purpose and handling |
| --- | --- |
| NEXT_PUBLIC_SUPABASE_URL | https://loepvqirejlkgsewzzkx.supabase.co |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Public API key for this same project |
| SESSION_SECRET | Server-only unique signing secret, at least 32 characters |
| SUPABASE_RUNTIME_DATABASE_URL | Server-only premia_runtime connection, with sslmode=verify-full |
| SUPABASE_RUNTIME_DB_CA | PEM text of the trusted CA certificate. Supported by the runtime pool and appropriate when a local Windows certificate path cannot exist in Vercel. |
| SUPABASE_RUNTIME_DB_CA_SHA256 | Lowercase SHA-256 of the CA DER certificate |
| SUPABASE_SECRET_KEY | Server-only privileged API key for approved server operations such as private Storage. Keep its use separate from the restricted PostgreSQL runtime role. |
| PREMIA_ACCOUNT_STORE | Keep disabled until complete account acceptance. The implemented account repository selects PostgreSQL only for postgres. |
| AUTH_MODE | Keep its current value until the complete storage cutover passes. Current local mode still makes the Supabase server compatibility adapter use JSON. |

SUPABASE_RUNTIME_DB_CA_FILE is the local alternative to the PEM text variable. A Windows path copied into Vercel cannot point to the local certificate. The pool still validates the CA pin, certificate and hostname with either source.

The current pool validates the direct endpoint db.loepvqirejlkgsewzzkx.supabase.co on port 5432 and the exact premia_runtime username. Connectivity from Vercel must be tested. If the deployment cannot reach that endpoint, a separately reviewed allowlist for the project's official pooler endpoint is needed before deployment. Supabase connection instructions are at https://supabase.com/docs/guides/database/connecting-to-postgres.

The existing package commands are npm ci for installation, npm run build for the production build, and npm start for a persistent Node server. Vercel uses the Next.js framework preset and the directory containing package.json. The current prestart production guard still requires the file-backed store, so it must be migrated with the final storage cutover.

Keep SUPABASE_MIGRATION_DATABASE_URL, bootstrap passwords and other migration-only administrator credentials local. They are not runtime application credentials.

Vehicle-document reminders and monthly reports currently start from instrumentation.ts. Their durable scheduling, external scheduler flags and cron secrets must be configured and verified before production. Private driver/supervisor documents, vehicle documents and repair bills require private Storage integration before local disk persistence can be retired.

No Vercel environment values were changed, no deployment was made and no deployed application was verified.
