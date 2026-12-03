# Current application integration status

Integration is incomplete. The hosted DEMO data is loaded, and the account access foundation is installed. Application activation is blocked by missing approved bootstrap identity values and remaining account/workflow repositories. Runtime flags stay disabled.

Files changed in this continuation include lib/auth/accounts.ts, lib/supabase/runtime-postgres.ts, lib/supabase/transport-directory.ts, app/api/users/route.ts, app/api/users/[id]/route.ts, app/api/people/route.ts, app/api/admin/settings/route.ts and app/api/transport/settings/route.ts. The reviewed SQL files 006, 007 and 008 were corrected for Supabase ownership and configuration validation, and 010_account_management_review.sql was added. Supporting scripts are apply-reviewed-account-access.cjs, provision-runtime-login.cjs, bootstrap-approved-admin.cjs and scripts/verify-postgres-account-routes.cjs.

The account repository implements login/session lookup, public registration, managed creation, school-filtered administration lists and details, administrator updates/deactivation/deletion, self-profile persistence primitives and password compare-and-swap. Corresponding account APIs select these methods only in PostgreSQL mode. The normal signed-cookie format and redirects are retained.

The actual reviewed SQL migrations 006, 007, 008 and 010 were applied transactionally to loepvqirejlkgsewzzkx after explicit approval. Failed permission attempts rolled back fully. Ownership transfer now uses temporary SET-role membership, restores it afterward and retains only the migration owner's grant capability on the safe session projection. School context uses transaction-local settings after validating the actor. Private function owners have NOLOGIN and NOBYPASSRLS. The approved runtime role was separately enabled for login with a generated credential saved only in ignored local files.

The dedicated runtime login connected to the actual hosted PostgreSQL endpoint with strict TLS, read the empty login projection and verified that it cannot read the credential schema. No real application account was provisioned. Bootstrap approval was recorded, but PREMIA_BOOTSTRAP_ADMIN_EMAIL, PREMIA_BOOTSTRAP_ADMIN_FULL_NAME and PREMIA_BOOTSTRAP_ADMIN_PASSWORD remain missing. The bootstrap script stops before any connection when required values are absent. An optional PREMIA_BOOTSTRAP_ADMIN_ID can preserve an explicitly approved source identity. Original development password hashes are not used.

Forty local HTTP requests passed through actual Next.js route exports, the account repository and real SQL in isolated PGlite PostgreSQL as premia_runtime. The test uses a Node HTTP bridge and substitutes the pg query transport with PGlite. It does not run the full Next.js middleware or use the hosted database. It verifies registration, duplicate email, login, incorrect password, inactive account rejection, signed cookies, unauthorized roles, cross-school lists/details, account edits, activation/deactivation, deletion, rollback on audit failure, parallel partial updates and competing password changes. All fixtures are synthetic and disposable. No JSON persistence was accessed during this test. Multiple PostgreSQL backends, browser rendering, full hosted CRUD and persistence after an actual application restart remain unverified.

TypeScript and lint passed. The production build passed after retrying outside the filesystem sandbox. The first build attempt encountered Windows EPERM creating a generated .next directory. Existing pages and components were not redesigned.

APPLICATION-ROUTE-CUTOVER-STATUS.json inventories every current API route file and exported method. It lists 85 API route files, including endpoints outside the earlier 81-file persistence-related subset. No route is marked fully complete without all applicable methods, role tests and frontend tests.

| Module | Tables | Status |
| --- | --- | --- |
| Accounts and authentication | app_users, private app_user_credentials, activities, notifications | Partial implementation and isolated HTTP/SQL tests passed. Dedicated hosted login verified. Bootstrap values, hosted positive login, linked writers and full Next.js/browser acceptance pending. |
| School and transport settings | schools, school_transport_settings | Existing GET/PATCH configuration paths remain on JSON. Password POST supports the PostgreSQL repository. |
| Students and parents | students and app_users | Account administration primitives implemented. Student CRUD, bulk import, parent/student linking and parent account workflow remain pending. |
| Teachers and attendance | transport_teachers, student_attendance, driver_attendance, teacher_transport_attendance, legacy_attendance, trips, trip_student_logs | Table mappings exist. Application attendance reads and writes remain pending. |
| Drivers and vehicles | drivers, driver_profiles, vehicles | Coupled account/profile creation, updates, deactivation and vehicle workflows remain pending. |
| Routes and assignments | routes, route_stops, route_pickup_points, route_assignments | Application repository migration and assignment concurrency tests pending. |
| Trips and schedules | trips, trip_student_logs, transport_schedules, pre_trip_checks | Application repositories and runtime state-transition tests pending. |
| History and calendar | student_transport_states/events/periods, route_assignment_history, calendar_events | Application repository migration pending. |
| Dashboards, tracking and RFID | existing entity tables, tracking_points, telemetry, rfid_taps | Counts and live paths remain JSON-backed. No hosted frontend acceptance yet. |
| Notifications, reports and reminders | notifications, notices, complaints, daily_reports/rows, monthly_report tables, vehicle_document_reminders | Repository, scheduler and idempotency acceptance pending. |
| Documents, repairs and bills | document_objects, vehicle_document tables, vehicle_repairs, repair_complaints | Private file transfer and private Storage integration pending. |
| External transport access | supervisor_profiles and guarded directory projection | Endpoint role boundaries retained. Adapter target corrected, but its SQL, assigned-student restriction, Storage and hosted account acceptance remain pending. |

Live JSON dependencies remain because activation has not been performed. The existing fallback is retained to preserve the working portal while the complete replacement is unfinished. The final target remains zero live JSON access.

The previous 537 DEMO records and source-file hashes are verified independently by verify-current-import.cjs. No imported DEMO record was edited by these account changes. The account-access approval runner verifies that app_users and app_user_credentials remain empty and the source ledger still has 537 entries.

For recovery, SQL migration hashes are recorded in migration_control.schema_versions. Runtime credentials and the prior environment file are stored only in Git-ignored backups. The application flags remain off, so rollback does not require reverting application writes made against Supabase. Future cutover must reconcile any new JSON writes before activation and preserve both stores for recovery.

VERCEL-CUTOVER-CONFIGURATION.md lists exact environment names and the Vercel settings location. No production deployment or remote Vercel configuration was changed.

Final read-only verification passed after account SQL and runtime provisioning: 537 complete DEMO rows verified across 19 tables, all 136 foreign keys checked with zero orphans, all 52 transport tables have forced RLS, and seven original files are unchanged. No real application accounts exist. The approved bootstrap operation remains blocked by missing local identity/password values. Runtime login credentials are configured; AUTH_MODE remains local and PREMIA_ACCOUNT_STORE remains unset.
