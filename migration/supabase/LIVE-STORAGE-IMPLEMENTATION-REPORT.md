# Live storage and implementation report

The active application still saves business records in data/premia.json. AUTH_MODE is local, PREMIA_ACCOUNT_STORE is unset and PREMIA_DATA_STORE is unset. Neither PostgreSQL switch was enabled. Newly entered records therefore still go to JSON. The 537 approved DEMO rows are present in Supabase separately; loading them did not switch the application's storage.

LIVE-STORAGE-AUDIT.json contains a fresh inspection of every one of the 85 API route files, exported methods, direct JSON calls and transitive helper dependencies. Sixty-six API files still contain direct readDb/mutateDb/writeDb calls. The graph also includes legacy fallback dependencies in newly implemented repositories. No localStorage, sessionStorage or IndexedDB business store was found in app or lib.

The only active JSON business database is data/premia.json. data/analysis-seed-summary.json is a summary, and data/backups/before-analysis-1794679585248.json is a historical backup. Four external-transport document objects are also preserved. The seven original files consist of three JSON files and four private document objects. Driver documents, vehicle documents, external documents and repair bills still use the local data folders named by their existing upload/download helpers.

| Module | Current live storage | Implementation and testing status |
| --- | --- | --- |
| Accounts and authentication | JSON, existing signed cookies | Previously implemented opt-in account repositories and private SQL. Dedicated hosted runtime login works. Linked driver/parent/supervisor writers, profile/settings combinations and full hosted/browser acceptance remain pending. |
| Student registry and bulk import | JSON | PostgreSQL path implemented in five route files with existing validation and response shapes. Student SQL 011 is installed after approval. Isolated HTTP/SQL CRUD, duplicate, school-scope, CSV preview, Excel export, history and rollback tests passed. Hosted authenticated CRUD and browser acceptance remain blocked by missing bootstrap settings. |
| Student transport assignment | JSON | Existing transport GET/POST/PUT use the same opt-in student repository. Academic-field restrictions, parent location/consent and transaction history tested in isolated PostgreSQL. |
| Teachers and transport attendance | JSON | Opt-in teacher and attendance workspace code implemented. SQL 012 is awaiting explicit approval, including removal of the incompatible active-teacher/route check. Add, assign, end transport, driver/teacher attendance create/update/read/delete and student trip-derived attendance were tested in isolation. |
| Students' trip attendance | JSON | PostgreSQL read/report paths now reconstruct attendance from trips and trip_student_logs. Manual daily marking remains forbidden as in the existing UI. The trip write endpoints still require migration. |
| Drivers and vehicles | JSON | Driver/account coupling, documents, vehicle CRUD and assignment commands remain pending. |
| Routes and bus/driver assignment | JSON | Student reads use verified route_assignments only. Route CRUD, bus/driver commands and route map persistence remain pending. No unverified legacy assignment was activated. |
| Trips, schedules and checks | JSON | Persistence migration pending. |
| Operations history and calendar | JSON | Student history writes are included atomically in the student repository. Other calendar/history views and mutations remain pending. |
| Dashboards and reports | JSON | Dashboard aggregates and non-attendance reports remain pending. Attendance reporting code uses the opt-in SQL workspace. |
| Notifications, notices, complaints, leaves | JSON | Persistence migration pending. |
| Fuel, maintenance, repairs and bills | JSON plus local private files | Persistence and private Storage integration pending. |
| Tracking and RFID | JSON | Persistence migration pending. |
| Reminders and scheduled reports | JSON and in-process timers | Persistence, durable scheduling and idempotent delivery migration pending. |
| External transport workspace | JSON plus private files | Existing role restrictions are preserved. The optional database adapter targets the current project, but complete assigned-record visibility and coupled user/file workflows remain pending. |

Student implementation files are lib/db/student-workspace.ts, app/api/students/route.ts, app/api/students/[id]/route.ts, app/api/students/bulk/route.ts, app/api/transport/students/route.ts, app/api/transport/students/[id]/route.ts and lib/transport/student-import-store.ts. The original business validation runs against a bounded school-specific relational workspace. Commits contain changed students, student history and new activity records only. A workspace revision and school transaction lock reject stale edits. JSON helpers are used only by the explicit local fallback.

Student removal retains a database tombstone and archived student snapshot because historical rows reference the student ID. The student disappears from the registry and ordinary detail requests return 404. Original history IDs and relationships remain valid. Tests verify these effects. New rows created by the current migration-preview repositories are DEMO; production data classification and the final cutover still require their controlled process.

Attendance implementation files are lib/db/attendance-workspace.ts, lib/attendance/store.ts, lib/transport/attendance.ts, app/api/attendance/management/route.ts and app/api/attendance/[personType]/[id]/route.ts. The old attendance mutators are retained for local mode, and their pure mutation builders are shared with SQL mode. Teachers, driver/teacher daily records and trip/student log projections retain their existing contracts. Historical teacher attendance requires a verified route assignment for the actual service date; missing assignments are reported rather than invented.

Pure helper type boundaries were narrowed in lib/db/index.ts, lib/transport/assignments.ts and lib/transport/student-import.ts. Student-only operations history capture was extracted in lib/transport/operations-history.ts while the original JSON mutator still performs both student and route-assignment capture. The runtime SQL dispatcher in lib/supabase/runtime-postgres.ts now includes the bounded student and attendance commands.

Testing used actual route exports over a local HTTP bridge, real SQL in disposable PGlite PostgreSQL and the premia_runtime role. Seventy JSON requests and two binary requests passed. The pg query transport was replaced by PGlite, so these are not hosted CRUD, full Next.js middleware, browser or multiple-backend race tests. There were zero hosted fixture connections in this suite and no source JSON reads/writes. The original verify-attendance.cjs regression suite also passed. TypeScript, lint and the production build passed.

The hosted student-schema application verified identical content fingerprints for all 52 transport tables before and after applying SQL 011. No hosted application records were added, edited or deleted. Original file checksums were verified unchanged. Backups are retained and ignored by Git.

The remaining acceptance blockers are missing PREMIA_BOOTSTRAP_ADMIN_EMAIL, PREMIA_BOOTSTRAP_ADMIN_FULL_NAME and PREMIA_BOOTSTRAP_ADMIN_PASSWORD; approval for SQL 012; linked account workflows; remaining domain repositories; hosted CRUD and frontend tests; private file Storage migration; and final source reconciliation. The new bootstrap password must be entered only into the ignored local environment. Existing development credentials remain excluded.

No module is marked fully complete until its actual application entry points, role boundaries, database persistence and frontend behavior pass the required hosted acceptance tests. A final all-module cutover remains pending. AUTH_MODE stays local throughout development.

The final isolated suite explicitly traps and counts filesystem reads/writes under the live data directory. All 70 JSON and two binary requests passed with zero trapped source-data access. Attendance SQL 012 remains unapplied while its approval question is pending.
