# Vercel deployment

Deploy the `main` branch of `Rajeshayy/gtsschool` using the Next.js preset.

`vercel.json` supplies the public database connection details:

- Project: School_project
- Project ID: `tnhmhutsfnyczymmpqsj`
- URL: `https://tnhmhutsfnyczymmpqsj.supabase.co`
- The publishable key, portal session mode, and Supabase data/account store settings.

All application records live in Supabase. `AUTH_MODE=local` refers to the portal's signed session cookies, not local file storage.

## Required private environment variables

In Vercel → Project → Settings → Environment Variables, add:

| Variable | Value |
| --- | --- |
| `SUPABASE_SECRET_KEY` | School_project's secret key from Supabase → Settings → API Keys |
| `SESSION_SECRET` | A unique random secret of at least 32 characters |

Select Production and any Preview environments you use. Copy the working values from your local `.env.local`, keeping them private. Never put either secret in GitHub or a `NEXT_PUBLIC_` variable.

Redeploy after saving environment variables. Open `/login` to sign in; `/api/auth/login` accepts POST requests from that form.

The Vercel function logs show the connected project ID after the database read succeeds. Login errors now identify missing connection settings, invalid API keys, legacy account store configuration, or missing session secrets without logging credentials.

## Verification

The database needs the migrated `portal_*` tables, `portal_read_database` and `portal_write_database` functions, and the private `portal-documents` bucket already present in School_project.

Locally, run `node scripts/verify-supabase-storage.cjs` with your private environment variables configured to verify database access and a temporary document upload/download/removal.
