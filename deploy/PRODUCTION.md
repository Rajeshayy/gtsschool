# Premia portal deployment

Deploy first as a private staging service on a single Linux VPS with persistent storage. The Caddy example admits the school VPN and restricts registration and parent linking to an operator-controlled address range. Keep the app listener on loopback. Public registration currently grants Operations and Driver accounts, and parent linking matches an existing phone number without verifying possession. Public launch with student data requires approval of a safer onboarding and linking process.

## Runtime and storage

The portal is a Next.js 15 App Router application with React 19, TypeScript, CSS and Node.js route handlers. API endpoints live under `app/api` and use JSON, multipart uploads, or download responses. Local account passwords use scrypt and signed session cookies. The middleware and API handlers enforce the six portal roles. Supabase client code exists as an optional authentication fallback. Operational reads and writes use `data/premia.json`, with no SQL connection string or schema migration.

Run exactly one Node application process. The JSON store reads and atomically replaces a whole file. It does not coordinate writers in separate processes or servers. Keep the entire `data` directory on an encrypted persistent filesystem, with an independent backup and a tested restoration process. This includes `driver-documents`, `external-transport-documents`, `vehicle-documents` and `vehicle-repair-bills`. Keep this directory outside the web root and version control. File size limits vary by feature. Individual transport documents are generally limited to 5 MiB and student imports to 10 MiB. Allow multipart requests large enough to carry the existing multiple-document forms.

## Required environment

Store server settings in `/etc/premia-portal/production.env`, readable by root only. The systemd service loads the file at runtime. Supply real values independently of the Git checkout.

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` (set in the service) |
| `AUTH_MODE` | `local` |
| `SESSION_SECRET` | New, random secret. Generate with `openssl rand -hex 32` and use the same value until an intentional session rotation. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Leave unset in local mode. The public prefix exposes values to the browser build. |
| `OPENAI_API_KEY`, `OPENAI_STUDENT_MODEL` | Optional PDF extraction credentials and model. Enable only with approved student document handling. |
| `RESEND_API_KEY`, `VEHICLE_DOCUMENT_EMAIL_FROM`, `VEHICLE_DOCUMENT_PORTAL_URL` | Optional document reminders. The sender must be verified and the portal URL must be its HTTPS URL. |
| `MONTHLY_TRANSPORT_EMAIL_FROM` | Optional monthly report sender. Falls back to the vehicle-document sender. |
| `VEHICLE_DOCUMENT_EXTERNAL_SCHEDULER`, `MONTHLY_TRANSPORT_EXTERNAL_SCHEDULER` | Leave unset or `false` for in-process jobs on this always-on server. |
| `VEHICLE_DOCUMENT_CRON_SECRET`, `MONTHLY_TRANSPORT_CRON_SECRET` | Set separate random values of at least 32 characters if the corresponding external scheduler is enabled. |

For optional external scheduling, POST hourly with `Authorization: Bearer <secret>` to the applicable endpoint, either `/api/vehicle-documents/reminders` or `/api/admin/monthly-transport-reports/run`. Approve email recipients and production delivery before enabling either mail feature.

## Release steps

1. Obtain approval for the host, data transfer and network access. Use a clean checkout of the approved release revision. Remove access to historic committed secrets and school records before publishing Git history. Rotate exposed credentials and investigate where earlier copies exist.
2. Install Node.js using the version in `.node-version`, plus npm, Caddy and systemd. Create the dedicated `premia` service user and install the source under `/srv/premia-portal`. Make sure the service user can read the application and write the runtime Next cache if required. Keep the private data directory owned by `premia` with access limited to that account and administrators.
3. From `/srv/premia-portal`, run `npm ci --include=dev`, then `npm run lint` and `npm run build`. Run `npm run typecheck` after the build generates Next's route types. Run `npm audit --omit=dev` against the release lockfile. Keep private records and production secrets out of the build directory until the build is complete.
4. Mount the persistent filesystem at `/srv/premia-portal/data` or bind-mount a protected directory there. Restore the authorized JSON file and matching uploads together before starting. Replace development passwords and provision an active Super Admin using the approved account process. Do not run the development seed scripts on the production store.
5. Write `/etc/premia-portal/production.env` with mode `0600`. Update the hostname and both network ranges in `deploy/Caddyfile`, then validate it with `caddy validate --config deploy/Caddyfile --adapter caddyfile`. Use DNS and trusted TLS for the production hostname. Install the validated configuration and expose port 443 through the agreed network controls. Do not expose port 3000.
6. Install `deploy/premia-portal.service` under `/etc/systemd/system/`. Confirm `/usr/bin/npm` matches the installed npm path. After approval run `sudo systemctl daemon-reload` and `sudo systemctl enable --now premia-portal`. The equivalent application command, with the production environment already loaded, is `npm start -- --hostname 127.0.0.1 --port 3000`. The npm prestart command validates the runtime environment and data.
7. From an allowed client, check `/login` over HTTPS, sign in as each of the six roles, check denied routes, verify upload and download with approved fixtures, and restart the staging service to verify persistence. Test restoring an independent backup into a different directory and compare the database and uploaded files. Switch production traffic only after the remaining security checks have been approved.

## Transport data acceptance

Before live transport operations, check all four mapped bus and driver assignments against the school roster. Upload the approved GeoJSON LineString for each route in **Transport → Bus Routes → Edit Route**, and confirm the real stop coordinates. The supplied local database has route assignments and stop names, but no verified road geometry or recorded GPS fixes. Live positions appear only when the portal has received real position records through an approved setup.

On staging, test student trip attendance, assigned teacher attendance, driver attendance, and bus/route report filters. Import representative Excel and CSV files, check duplicates and unassigned students, and download the error workbook. Keep these fixtures outside the school dataset.

## Release gates

- The checked-in historical environment and JSON database must be treated as sensitive. Removing those paths from later commits does not remove older Git objects.
- The release lockfile overrides Next.js's PostCSS dependency to 8.5.23 on the Next.js 15 line. The production dependency audit reports zero findings for this lockfile. Recheck the audit before release.
- Validate the actual Linux host, TLS, authorized network ranges, disk permissions, backup restores and the upload workflows on staging. Public onboarding, parent verification, authentication throttling and a broader authorization review require separate security approval before public launch.
- Retain the last approved application build and take an independent data backup before a release. Roll back the application separately from data. Restore data only with explicit approval because restoration can overwrite newer records.
