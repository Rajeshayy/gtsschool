# Supabase cutover checklist

A module is complete only when its normal entry points pass runtime tests against PostgreSQL, its role and school boundaries pass negative tests, and its Supabase-mode paths do not use the live JSON store. The [file and route inventory](APPLICATION-CUTOVER-REVIEW.md#file-by-file-persistence-inventory) is the baseline for all 124 persistence-related files and 81 API routes. Each entry remains pending until its applicable runtime work is verified or its non-runtime purpose is confirmed.

| Dependency order | Area | Status | Tests and next work |
| --- | --- | --- | --- |
| 0 | Approved demo import | Complete | 537 demo rows verified directly across 19 hosted tables. This verifies data loading only. |
| 1 | Runtime connection and transaction boundary | Implemented, local checks only | Server-only exact-target TLS configuration and school context. Provision dedicated runtime role and reviewed RLS before enabling any callers. |
| 2 | Authentication, sessions, authorization, user and parent accounts | Blocked for production cutover | Test locally with synthetic accounts. Production requires verified account provisioning and separate credential permissions. |
| 3 | School and transport settings | Pending | Test school-scoped read, edit, password workflow and audit parity. |
| 4 | Students, teachers, drivers, vehicles and bulk forms | Pending | Test CRUD, bulk validation, relationship restrictions and concurrent edits. |
| 5 | Routes, stops, pickups, assignments and substitutions | Pending | Test overlap prevention, linking, removal and historical parity. |
| 6 | Trips, schedules, checks, attendance, leaves and history | Pending | Resolve current versus legacy attendance mapping. Test atomic state changes and time-zone boundaries. |
| 7 | Admin and transport dashboards, parent and driver portals, tracking and RFID | Pending | Test read parity, ordering, freshness and unauthorized data access. |
| 8 | Notifications, notices, complaints, reports, exports, reminders and jobs | Pending | Test recipients, formatting, retry behavior and delivery deduplication. |
| 9 | Driver, supervisor and vehicle documents, repairs and repair bills | Blocked for production file transfer | Rehearse private storage and metadata in isolation. Existing private file transfer requires separate approval. |
| 10 | Application-wide production cutover | Pending | Reconcile source changes, verify every route, demonstrate zero live JSON operations and test recovery before enabling PostgreSQL writes. |

The runtime connection expects SUPABASE_RUNTIME_DATABASE_URL, SUPABASE_RUNTIME_DB_CA_FILE and SUPABASE_RUNTIME_DB_CA_SHA256. Use a provisioned premia_runtime identity with explicitly reviewed grants. The imported schema currently denies ordinary API roles. Transaction settings communicate server-verified identity to future RLS policies and do not implement those policies themselves. No runtime route uses the new connection yet.
 
## Authentication and account access phase

- Implemented: opt-in server-side account lookup by normalized email and by signed session account/school. Existing signing, cookie options, login redirects and response shapes are retained. Database errors in login use a fixed message in logs.
- Runtime-tested in isolated PostgreSQL: scoped session lookup and cross-school rejection, inactive and demo handling, direct credential denial, anonymous function denial, and rollback. The reviewed SQL uses a NOLOGIN, NOBYPASSRLS function owner and grants application access only to the two narrowly scoped functions.
- Runtime-tested with a fixture repository and actual Next.js handlers: successful login, bad password, inactive user, HttpOnly cookie, expiry, unauthorized role and wrong-school signed session. Type checking passed.
- Hosted read-only connectivity: passed using strict TLS against hctvyzcofdjkevrtdpqg with the existing catalog inspector. The runtime role and auth SQL were not applied to Supabase.
- Pending: test the full Next.js HTTP to PostgreSQL path end to end using a dedicated runtime login. Migrate and test all account mutation paths as one unit, including registration, admin user management, parent/driver/supervisor creation, deactivation, and password/profile changes. Ensure session behavior reflects current account role and status in every layout and route before production cutover.
- Production blocked: keep PREMIA_ACCOUNT_STORE unset until the account writers are ready, the SQL and dedicated runtime identity are approved, and explicitly approved real accounts have been provisioned. Current account writers use JSON. No credentials or account data were transferred. No other module migration started.

### Account write continuation

- Implemented and statically checked: app/api/auth/register/route.ts, lib/auth/accounts.ts, lib/supabase/runtime-postgres.ts. The PostgreSQL registration path does not access JSON. The disabled-by-default flag preserves the existing local backend.
- Tested against isolated PostgreSQL under premia_runtime: 007_public_registration_review.sql creates the account, retains its scrypt hash, and writes the activity and notification atomically. Verified case-insensitive duplicate rejection, blocked privileged registration, anonymous denial, denied direct writes, and rollback on an audit insert conflict.
- Pending account write paths: app/api/users/route.ts, app/api/users/[id]/route.ts, app/api/people/route.ts, app/api/parents/route.ts, app/api/admin/settings/route.ts, app/api/transport/settings/route.ts, app/api/transport/drivers/route.ts, app/api/transport/drivers/[id]/route.ts, app/api/transport/external-users/route.ts. Also review app/api/driver/me/route.ts, app/api/driver/bus/route.ts and app/api/parent/link/route.ts for coupled account lookups or writes before enabling the account backend.
- Pending verification: full Next.js HTTP-to-PostgreSQL route tests, concurrent account updates, all administrative activation/deactivation cases and audit parity for coupled workflows.
- Blocked for production: reviewed SQL, dedicated login provisioning and explicit activation approval. No hosted SQL or credential changes and no other module migration performed.

### Managed account creation continuation

- Implemented for opt-in PostgreSQL mode: POST app/api/users/route.ts and POST app/api/people/route.ts, using lib/auth/accounts.ts and lib/supabase/runtime-postgres.ts. Admins can create either admin role with account, credential, activity and notification writes committed together.
- Tested in isolated PostgreSQL as premia_runtime: migration 008_managed_account_creation_review.sql passed admin and transport-admin creation, inactive creation, duplicate email, non-admin and cross-school rejection, and rollback on audit conflict. An HTTP-handler test exposed that the bootstrap's app_user_email_unique index can report duplicates before the runtime index. Both registration and managed creation now map either unique-index error to their existing duplicate response. The full HTTP matrix remains pending.
- Still pending: managed account list/detail/update/deletion and role or activation changes in app/api/users/route.ts, app/api/users/[id]/route.ts and app/api/people/route.ts. Also pending are profile and password writes in app/api/admin/settings/route.ts and app/api/transport/settings/route.ts, parent linking and account workflows in app/api/parents, app/api/parent/link, app/api/transport/drivers, app/api/driver and app/api/transport/external-users. No concurrent update or networked Next.js-to-PostgreSQL test completed.
- Production remains blocked. Keep PREMIA_ACCOUNT_STORE disabled. No hosted SQL, runtime role provisioning, production account writes or unrelated module migration performed.


### Current project DEMO data import

Completed for loepvqirejlkgsewzzkx under explicit user approval. First run inserted 537 DEMO records; second run inserted zero and completely verified/reused 537. Independent read-only verification passed for all rows, IDs, ledger entries, classifications and 136 foreign keys with zero orphans. All 52 transport tables retain forced RLS. Seven original data files are unchanged. The 203 quarantined and nine archive-only entries remain excluded. No application storage or authentication flags were activated. Evidence is in CURRENT-DEMO-MIGRATION-REPORT.md and CURRENT-DEMO-HOSTED-VERIFICATION.json.

### Current-project account continuation

Completed and tested locally are administrator account list/detail/update/delete and activation paths, plus admin and transport password POST paths. Actual files are app/api/users/route.ts, app/api/users/[id]/route.ts, app/api/people/route.ts, app/api/admin/settings/route.ts and app/api/transport/settings/route.ts, backed by lib/auth/accounts.ts and lib/supabase/runtime-postgres.ts. Runtime and directory utilities are now pinned to loepvqirejlkgsewzzkx. SQL 006,007,008,010 was explicitly approved and installed with checksum tracking. The runtime login was separately approved, provisioned and verified with strict TLS and restricted permissions.

Forty isolated HTTP/SQL requests passed under premia_runtime, including duplicate, authorization, school isolation, rollback, activation, deletion, parallel partial edits and concurrent password changes. Typecheck, lint and production build passed. These tests use a Node bridge to actual Next.js handlers and PGlite query transport. Full Next.js middleware, hosted positive login, browser display and multi-backend concurrency remain pending.

Bootstrap account approval is recorded, but the three required local bootstrap identity/password settings are absent. No real accounts or development credentials were provisioned. All flags stay disabled. Remaining linked driver, parent and external-user writers and the complete business-module cutover remain pending. Every API route is tracked in APPLICATION-ROUTE-CUTOVER-STATUS.json. No module is marked fully complete.

### Student and attendance persistence continuation

Current live writes remain JSON because both PostgreSQL flags are disabled and AUTH_MODE is local. The fresh audit covers all 85 API files and identifies 66 with direct JSON helper calls. LIVE-STORAGE-AUDIT.json lists every route and helper dependency.

Implemented opt-in student registry, bulk import, transport assignment, student history and removal in five student API files using lib/db/student-workspace.ts. SQL 011 was approved and installed with unchanged-content fingerprints across all 52 hosted tables. Existing student IDs and history are preserved; logical removal retains a tombstone for foreign-key history.

Implemented opt-in teacher and attendance workspaces and management/detail API paths. SQL 012 remains awaiting approval. It corrects the active-teacher-without-route constraint to preserve the existing end-transport workflow. Student attendance continues to be recorded on trips, and the trip writers remain pending.

The suite now passes 70 JSON HTTP requests plus two binary file requests against real isolated PostgreSQL SQL as premia_runtime. Tests cover CRUD, tenant and role denial, duplicate handling, stale revisions, audit-failure rollback, CSV preview, Excel export, student history, teacher assignment/end, driver/teacher day attendance and date/class-filtered student trip attendance. The existing attendance regression suite, typecheck, lint and production build also passed. Hosted positive CRUD, full middleware/browser verification and multiple-backend concurrency remain pending.

No frontend design or runtime flags were changed. Bootstrap values remain missing. Drivers, vehicles, route commands, trips, dashboards, other reports, communication, tracking, repairs, private files and scheduling still require repository migration. No module is marked fully accepted.
