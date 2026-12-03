# Supabase application cutover review

Scope is project hctvyzcofdjkevrtdpqg. The hosted import previously verified 537 demo rows across 19 tables. This review is static and performs no application changes, database writes, imports, or authentication changes.

## Storage and request flow

Browser forms and dashboards use Next.js pages, components and API routes. JSON HTTP requests and responses are API contracts and should stay intact. The browser storage scan found no runtime localStorage, sessionStorage or IndexedDB data store. Server-rendered pages also access the store directly. The API connection probe and the 55-table bootstrap do not switch application storage.

lib/db/index.ts owns data/premia.json. readDb can write when it seeds missing storage, normalizes roles and routes, fills defaults, or initializes operations history. writeDb rewrites the full JSON snapshot through a temporary file and rename. mutateDb reads, applies a callback, captures operations history and writes back. Local user helpers, pickup/drop aggregation, alerts, activity and notification helpers are also in this module. Explicit read/modify/write sequences must become transactions. Preserve the normalization results through a reviewed one-time reconciliation and enforce the rules at write boundaries. Ordinary reads should have zero side effects.

Documents have separate metadata and file contents. Driver documents, external transport documents, vehicle documents and repair bills use private local folders. Their metadata, bytes, download routes, exports and reminders have different dependencies and require a coordinated migration. Keep existing private files and backups. Inventory checksums, sizes, ownership and links; move only approved files to private Storage. Apply existing authorization before fetching bytes or issuing short-lived access. Use compensation and idempotency for database and object-storage failures.

## Required changes by module

| Area | Existing integration points | Supabase implementation work |
| --- | --- | --- |
| Authentication and accounts | lib/auth, middleware, lib/supabase/server.ts, auth routes, layouts, users, parents, driver profile, external user routes | Keep signed cookies, identity IDs, login redirects, registration rules, deactivation and parent/driver linkage. Use app_users and private credentials storage through separate server-side grants. Verify supported hashes and explicitly provision approved active accounts. Never activate imported demo, retired or development credentials. Retain Edge token verification and recheck active account and role in Node handlers. An Auth provider change is a separate decision. |
| Entities and forms | Students, bulk import, drivers, vehicles, student-routes, routes and pickups, fleet, people, parents, users, transport aliases | Preserve request schemas, responses, status codes, text search, current sort order and IDs. Move validation and writes into school-scoped repositories. Use atomic bulk import, race-safe IDs, and relationship checks. Preserve existing removal and deactivation effects without adding cascades. |
| Transport operations | Allocation, trips, schedules, pre-trip checks, substitutions, operations calendar and history | Coordinate assignments, active trip and overlap rules, trip logs and history in one transaction. Map current vs historical assignments, preserve actual arrival time and overnight / Asia-Kolkata boundaries. Verify the route/stop/pickup ordering and route selectors. |
| Attendance and parent/driver workflows | lib/attendance/store.ts, people and attendance pages, attendance management/history, leaves, parent linking and driver pages | Distinguish current student, teacher and driver day records from legacy attendance and trip logs. Verify storage and constraints for each attendance mode before moving it. Preserve date and roster scoping, absence and delete semantics, parent-child visibility and driver ownership. |
| Tracking and dashboards | Admin and transport dashboards, tracking ingestion and reads, RFID, pickup/drop, alerts, insights and AI context | Query by school and time window. Preserve latest known vs live coordinates, trip/vehicle fallbacks, dashboard totals and feed ordering. Test sensitive fields and AI inputs. Bound and index high-volume history. |
| Notifications, reports and calendar | Notifications, notices, complaints, calendar, reports, admin monthly reports, transport reports and exports | Preserve recipient scoping, read state, notices and scheduled events, aggregation and export formats. Persist idempotency and delivery claims so multiple app instances cannot send the same report or reminder twice. |
| Repairs and documents | Vehicle document store, export and alert endpoints, driver docs, external docs, repair complaints and vehicle repairs | Preserve upload/review actions, audit events, signed or guarded downloads, expiry status and bill access. Keep binary and metadata migrations consistent and separately approve uploads. |
| Startup and jobs | instrumentation.ts, scripts/check-production.cjs, seed and verification scripts | Make production readiness checks reflect selected storage and authentication modes. Move timers to a single durable scheduler or database lease with deduplicated runs. Confine JSON seed tools to isolated fixture directories and keep backup and inspection workflows read-only. |

## Schema and access gaps to resolve

- Reconcile all DbSchema fields with hosted columns and constraints, especially student attendance, the distinct external/driver account profiles, parent links, document ownership, route history, report deliveries and settings. The bootstrap has legacy_attendance but no dedicated student_attendance table. Establish a tested typed mapping or propose an additive migration for each gap. Do not turn historical rows into live assignments to fill gaps.
- Imported demo data is a verified subset. Compare current JSON snapshot with the import report, reconcile any post-snapshot writes and quarantine decisions, and keep demo and production visibility explicitly separate. A demo label alone does not define who may see the record.
- The bootstrap enables and forces RLS, and revokes ordinary API-role access. It does not provide runtime policies. Use a dedicated least-privilege server-only role with school and role scoped SQL access. Keep credentials and storage separate. Test table grants, views/functions and browser reachability. The optional directory adapter in lib/supabase/transport-directory.ts is pinned to the old project and can only be retargeted after its SQL and grants are reviewed.
- Current external supervisor permissions include the student directory, fleet tracking and specific repair endpoints. Freeze the actual endpoint and method matrix before any change. Student directory returns only name, class and route. Keep the existing authorized repair/tracking scope and prevent parent names, contact details and cross-school leakage. If any current behavior conflicts with the desired permissions, resolve it before implementation.
- Preserve frontend and server DTOs while migrating query internals. Avoid running full-table object snapshots via a generic JSON adapter. Account for multi-table transactions, row locking for claims, date/time conversion, null vs empty, generated IDs and backward-compatible filters.

## Implementation and rollout order

1. Freeze the API response and role matrix from the inventory. Capture baseline contracts with isolated fixtures and current screens, including current user/session lookups. Record JSON/source hashes and take an approved hosted backup or snapshot before schema changes.
2. Review residual data and field mappings against the current hosted catalog. Review additive schema and grants in isolated PostgreSQL. Configure an independent runtime TLS credential, never the migration database administrator credential.
3. Build server-side repositories and transaction boundaries. Begin with school, accounts and settings, then vehicles, drivers, routes, pickups, students and parent links. Maintain stable types and wire server layouts plus account/session lookups before enabling any Supabase-backed module for users.
4. Move coordinated commands for allocation, assignments, trips, attendance, schedules and operations history. Preserve writes to history, activity and notifications in the same transaction where applicable.
5. Migrate queries for dashboards, tracking, RFID, calendar, notifications, complaints, reports and exports. Rehearse private document metadata and files and scheduled jobs. Stub or suppress external outbound notifications during verification.
6. Run school- and role-scoped read comparisons against isolated fixtures and approved demo rows. Use a single writer per domain and avoid splitting related transactions across databases. Place production into an approved write pause for final source reconciliation, then switch the verified domains together.
7. Verify live counts and smoke workflows before reopening writes. Preserve original JSON and secret-bearing backups under controlled access. Save reconciliation evidence and PostgreSQL recovery checkpoints. After Supabase accepts writes, switching back to old JSON would lose those changes unless the writes are replayed or reconciled first.

## Test and acceptance plan

- Run typecheck, lint and a production build. Assert that Supabase mode fails closed on missing configuration, credential mismatch or unavailable database, and performs no JSON reads or writes on live request paths.
- Test each inventoried HTTP method under every relevant role, including logged out, disabled, wrong school, wrong parent or driver, and external supervisors. Compare status, payload, cookies and redirects to baseline. Verify no credential fields or unauthorized document links reach HTML, client bundles or responses.
- Run end-to-end flows for dashboard totals, add/edit/deactivate records, bulk student import, route and pickup operations, vehicle and driver allocation, trip start/complete, historical attendance, parent linking/leave, real tracking/RFID, calendar, notices and notifications, reports and exports, repairs and uploads. Check persistence on refresh and restart.
- Exercise concurrent edits, double submissions, overlapping assignments, bulk rollback, stale edits, duplicate job ticks, upload failure and reports timeouts. Check for partial writes, leaked rows, duplicate notifications and orphaned files.
- Verify hosted row counts, IDs, foreign keys, RLS, demo exclusions and read parity before enabling the application. Confirm JSON checksums and backup restoration. Migration work remains gated on approval of the implementation plan and any additional hosted schema, storage or cutover operations.

## File-by-file persistence inventory

The list below records static call sites, imports that delegate to persistence, and filesystem or browser storage references. Route methods identify the affected endpoint surface. Helpers that operate on already-loaded DbSchema values are called out where relevant. Static matching cannot confirm deployment-specific paths or authorization behavior, which the rollout tests must exercise.

Scanned 280 source files across application, helpers, components and scripts. The index lists 124 files, including 81 API route files.

- `app/(app)/checks/page.tsx` — `1: readDb`; `6: readDb`
- `app/(app)/insights/page.tsx` — `1: readDb`; `6: readDb`
- `app/(app)/layout.tsx` — `3: currentProfile`; `4: readDb`; `11: currentProfile`; `28: readDb`
- `app/(app)/people/page.tsx` — `1: currentProfile`; `2: readDb`; `9: currentProfile`; `19: readDb`
- `app/(app)/pickup-drop/export/route.ts` (GET) — `2: supabaseServer`; `10: supabaseServer`
- `app/(app)/pickup-drop/page.tsx` — `2: supabaseServer`; `12: supabaseServer`
- `app/(app)/settings/page.tsx` — `1: currentProfile`; `2: readDb`; `8: currentProfile`; `18: readDb`
- `app/(app)/today/page.tsx` — `1: readDb, getPickupDropData`; `8: readDb`; `18: getPickupDropData`
- `app/admin/layout.tsx` — `3: currentProfile`; `4: readDb`; `10: currentProfile`; `18: readDb`
- `app/api/admin/dashboard/route.ts` (GET) — `2: requireRole`; `3: readDb`; `6: requireRole`; `8: readDb`
- `app/api/admin/monthly-transport-reports/route.ts` (GET, PUT, POST) — `3: requireRole`; `4: mutateDb, readDb`; `5: sendMonthlyTransportReport`; `10: requireRole`; `12: readDb`; `25: requireRole`; `30: mutateDb`; `35: requireRole`; `41: readDb`; `44: sendMonthlyTransportReport`
- `app/api/admin/monthly-transport-reports/run/route.ts` (POST) — `3: runMonthlyTransportReports`; `16: runMonthlyTransportReports`
- `app/api/admin/notifications/route.ts` (OPTIONS, GET, PATCH) — `2: requireRole`; `4: mutateDb, pushActivity, readDb`; `11: requireRole`; `14: readDb`; `45: requireRole`; `50: mutateDb`; `74: pushActivity`
- `app/api/admin/reports/route.ts` (OPTIONS, GET) — `2: requireRole`; `4: readDb`; `11: requireRole`; `14: readDb`
- `app/api/admin/settings/route.ts` (OPTIONS, GET, PATCH, POST) — `2: requireRole`; `5: mutateDb, pushActivity, readDb`; `12: requireRole`; `15: readDb`; `39: requireRole`; `44: mutateDb`; `86: pushActivity`; `113: requireRole`; `131: mutateDb`; `139: pushActivity`
- `app/api/admin/tracking/route.ts` (OPTIONS, GET) — `2: requireRole`; `4: readDb`; `11: requireRole`; `14: readDb`
- `app/api/admin/trips/route.ts` (OPTIONS, GET, POST, PUT, DELETE) — `2: requireRole`; `4: mutateDb, pushActivity, readDb`; `11: requireRole`; `14: readDb`; `64: requireRole`; `75: mutateDb`; `102: pushActivity`; `116: requireRole`; `123: mutateDb`; `142: pushActivity`; `156: requireRole`; `162: mutateDb`; `166: pushActivity`
- `app/api/ai/route.ts` (OPTIONS, POST) — `3: getSessionUserFromRequest`; `5: mutateDb, readDb`; `16: getSessionUserFromRequest`; `40: readDb`; `66: mutateDb`; `88: mutateDb`; `141: readDb`
- `app/api/allocation/route.ts` (OPTIONS, POST) — `2: requireRole`; `4: mutateDb`; `11: requireRole`; `21: mutateDb`
- `app/api/attendance/[personType]/[id]/route.ts` (GET) — `2: requireRole`; `3: readDb`; `9: requireRole`; `20: readDb`
- `app/api/attendance/management/route.ts` (GET, POST, DELETE) — `5: requireRole`; `6: mutateDb, readDb`; `8: deleteAttendance, saveAttendance`; `22: requireRole`; `28: readDb`; `89: requireRole`; `98: mutateDb`; `111: mutateDb`; `129: saveAttendance`; `134: requireRole`; `140: deleteAttendance`
- `app/api/auth/login/route.ts` (OPTIONS, POST) — `2: getUserByEmail, readDb`; `56: getUserByEmail`; `89: readDb`
- `app/api/auth/me/route.ts` (OPTIONS, GET) — `3: getUserById`; `21: getUserById`
- `app/api/auth/register/route.ts` (OPTIONS, POST) — `2: createUser, getUserByEmail`; `110: getUserByEmail`; `123: createUser`
- `app/api/calendar/route.ts` (OPTIONS, POST, DELETE) — `3: requireRole`; `5: mutateDb`; `12: requireRole`; `27: mutateDb`; `68: requireRole`; `74: mutateDb`
- `app/api/checks/route.ts` (OPTIONS, POST) — `3: requireRole`; `5: mutateDb`; `24: requireRole`; `41: mutateDb`
- `app/api/complaints/route.ts` (OPTIONS, POST, PATCH) — `3: requireRole`; `5: mutateDb`; `12: requireRole`; `39: mutateDb`; `72: requireRole`; `83: mutateDb`
- `app/api/driver-documents/[id]/route.ts` (POST, GET) — `5: requireRole`; `6: readDb, mutateDb`; `14: requireRole`; `17: readDb`; `34: fs.mkdir`; `39: fs.writeFile`; `42: mutateDb`; `55: fs.unlink`; `60: fs.unlink`; `67: requireRole`; `71: readDb`; `77: fs.readFile`
- `app/api/driver/bus/route.ts` (OPTIONS, POST) — `2: requireRole`; `4: mutateDb`; `11: requireRole`; `18: mutateDb`
- `app/api/driver/me/route.ts` (OPTIONS, GET, PUT) — `2: requireRole`; `4: mutateDb, readDb`; `11: requireRole`; `14: readDb`; `90: requireRole`; `94: mutateDb`
- `app/api/drivers/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `2: requireRole`; `4: mutateDb, pushActivity, pushNotification, readDb`; `12: requireRole`; `16: readDb`; `25: requireRole`; `32: mutateDb`; `79: pushActivity`; `85: pushNotification`; `99: requireRole`; `103: mutateDb`; `114: pushActivity`
- `app/api/drivers/route.ts` (OPTIONS, GET, POST) — `3: requireRole`; `5: mutateDb, pushActivity, pushNotification, readDb`; `13: requireRole`; `16: readDb`; `35: requireRole`; `54: mutateDb`; `93: pushActivity`; `99: pushNotification`
- `app/api/external-transport/students/route.ts` (GET) — `3: requireRole`; `4: readDb`; `8: requireRole`; `20: readDb`
- `app/api/fleet/route.ts` (OPTIONS, POST, PATCH) — `3: requireRole`; `5: mutateDb`; `12: requireRole`; `32: mutateDb`; `65: mutateDb`; `105: mutateDb`; `148: mutateDb`; `173: requireRole`; `182: mutateDb`; `199: mutateDb`; `226: mutateDb`; `258: mutateDb`
- `app/api/leaves/route.ts` (OPTIONS, POST, DELETE) — `3: requireRole`; `5: mutateDb`; `16: requireRole`; `30: mutateDb`; `63: requireRole`; `69: mutateDb`
- `app/api/notices/route.ts` (OPTIONS, POST, PATCH) — `3: requireRole`; `5: mutateDb`; `12: requireRole`; `24: mutateDb`; `45: requireRole`; `54: mutateDb`; `66: mutateDb`; `81: mutateDb`
- `app/api/notifications/route.ts` (GET, PATCH) — `2: requireRole`; `3: mutateDb, readDb`; `7: requireRole`; `9: readDb`; `15: requireRole`; `19: mutateDb`
- `app/api/parent/link/route.ts` (OPTIONS, POST) — `2: requireRole`; `4: mutateDb`; `15: requireRole`; `24: mutateDb`
- `app/api/parents/[id]/route.ts` (OPTIONS, PUT) — `2: requireRole`; `4: mutateDb, pushActivity`; `11: requireRole`; `17: mutateDb`; `40: pushActivity`
- `app/api/parents/route.ts` (OPTIONS, GET, POST) — `2: requireRole`; `4: createUser, getUserByEmail, mutateDb, pushActivity, readDb`; `16: requireRole`; `19: readDb`; `42: requireRole`; `55: getUserByEmail`; `59: createUser`; `68: mutateDb`; `76: pushActivity`
- `app/api/people/route.ts` (OPTIONS, GET, POST, PATCH) — `2: requireRole`; `4: createUser, getUserByEmail, listUsers, updateUser`; `12: requireRole`; `15: listUsers`; `29: requireRole`; `42: getUserByEmail`; `44: createUser`; `71: requireRole`; `87: updateUser`
- `app/api/portal/route.ts` (OPTIONS, GET) — `2: getSessionUserFromRequest`; `4: readDb`; `15: getSessionUserFromRequest`; `18: readDb`
- `app/api/repair-complaints/route.ts` (GET, POST, PATCH) — `3: requireRole`; `4: mutateDb, readDb`; `18: requireRole`; `22: readDb`; `31: requireRole`; `52: mutateDb`; `57: requireRole`; `68: mutateDb`
- `app/api/reports/route.ts` (OPTIONS, POST) — `2: requireRole`; `4: mutateDb`; `11: requireRole`; `21: mutateDb`
- `app/api/rfid/route.ts` (OPTIONS, POST, PATCH) — `3: requireRole`; `5: mutateDb`; `12: requireRole`; `24: mutateDb`; `186: requireRole`; `193: mutateDb`
- `app/api/routes/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `4: requireRole`; `6: mutateDb, pushActivity, readDb`; `13: requireRole`; `17: readDb`; `23: requireRole`; `29: mutateDb`; `49: pushActivity`; `63: requireRole`
- `app/api/routes/route.ts` (OPTIONS, GET, POST) — `4: requireRole`; `6: mutateDb, pushActivity, readDb`; `13: requireRole`; `16: readDb`; `36: requireRole`; `47: mutateDb`; `66: mutateDb`; `84: pushActivity`
- `app/api/settings/route.ts` (OPTIONS, GET, PATCH) — `2: requireRole`; `4: mutateDb, readDb`; `11: requireRole`; `13: readDb`; `18: requireRole`; `22: mutateDb`
- `app/api/student-routes/[id]/pickups/route.ts` (POST) — `3: requireRole`; `4: readDb, mutateDb, pushActivity`; `8: requireRole`; `21: mutateDb`; `31: pushActivity`; `38: readDb`
- `app/api/student-routes/route.ts` (GET, POST) — `3: requireRole`; `4: readDb`; `9: requireRole`; `11: readDb`; `15: requireRole`
- `app/api/students/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `3: requireRole`; `5: mutateDb, pushActivity, readDb`; `16: requireRole`; `20: readDb`; `46: requireRole`; `52: mutateDb`; `104: pushActivity`; `122: requireRole`; `126: mutateDb`; `130: pushActivity`
- `app/api/students/bulk/route.ts` (POST, GET) — `1: importStudentRows`; `4: requireRole`; `5: readDb`; `66: readDb`; `99: requireRole`; `111: readDb`; `132: importStudentRows`; `137: requireRole`; `139: readDb`
- `app/api/students/route.ts` (OPTIONS, GET, POST, PATCH) — `2: importStudentRows`; `6: requireRole`; `8: mutateDb, pushActivity, readDb`; `20: requireRole`; `23: readDb`; `44: requireRole`; `66: importStudentRows`; `85: readDb`; `97: readDb`; `104: mutateDb`; `140: pushActivity`; `158: requireRole`; `165: mutateDb`
- `app/api/substitute/route.ts` (OPTIONS, POST) — `3: requireRole`; `5: mutateDb`; `12: requireRole`; `27: mutateDb`
- `app/api/tracking/bus/[id]/route.ts` (OPTIONS, GET) — `2: requireRole`; `4: readDb`; `19: requireRole`; `23: readDb`
- `app/api/tracking/buses/route.ts` (OPTIONS, GET) — `3: requireRole`; `5: readDb`; `16: requireRole`; `19: readDb`
- `app/api/tracking/location/route.ts` (OPTIONS, POST) — `3: requireRole`; `5: mutateDb, pushActivity, pushNotification`; `21: requireRole`; `53: mutateDb`; `119: pushNotification`; `126: pushActivity`
- `app/api/transport/alerts/route.ts` (OPTIONS, GET, PATCH) — `2: requireRole`; `4: mutateDb, pushActivity, readDb`; `12: requireRole`; `15: readDb`; `48: requireRole`; `55: mutateDb`; `75: pushActivity`; `84: pushActivity`
- `app/api/transport/buses/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `2: requireRole`; `6: mutateDb`; `7: pushActivity`; `8: pushNotification`; `9: readDb`; `31: requireRole`; `35: readDb`; `62: requireRole`; `68: readDb`; `77: mutateDb`; `161: pushActivity`; `167: pushNotification`; `184: requireRole`; `188: mutateDb`; `198: pushActivity`
- `app/api/transport/buses/route.ts` (OPTIONS, GET, POST) — `3: requireRole`; `9: mutateDb`; `10: pushActivity`; `11: pushNotification`; `12: readDb`; `30: requireRole`; `33: readDb`; `58: requireRole`; `81: mutateDb`; `158: pushActivity`; `164: pushNotification`
- `app/api/transport/dashboard/route.ts` (OPTIONS, GET) — `2: requireRole`; `6: readDb`; `23: requireRole`; `26: readDb`
- `app/api/transport/drivers/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `3: requireRole`; `9: mutateDb`; `10: pushActivity`; `11: pushNotification`; `12: readDb`; `38: requireRole`; `42: readDb`; `65: requireRole`; `72: mutateDb`; `223: pushActivity`; `229: pushNotification`; `246: requireRole`; `250: mutateDb`; `279: pushActivity`
- `app/api/transport/drivers/route.ts` (OPTIONS, GET, POST) — `3: requireRole`; `10: mutateDb`; `11: pushActivity`; `12: pushNotification`; `13: readDb`; `33: requireRole`; `36: readDb`; `59: requireRole`; `108: mutateDb`; `205: pushActivity`; `211: pushNotification`
- `app/api/transport/external-users/[id]/documents/route.ts` (GET) — `4: requireRole`; `5: readDb`; `9: requireRole`; `12: readDb`; `16: fs.readFile`
- `app/api/transport/external-users/route.ts` (GET, POST, PATCH) — `13: requireRole`; `15: mutateDb, readDb`; `36: requireRole`; `40: readDb`; `58: requireRole`; `156: fs.mkdir`; `162: fs.writeFile`; `168: mutateDb`; `179: fs.unlink`; `185: fs.unlink`; `197: requireRole`; `205: mutateDb`
- `app/api/transport/notifications/route.ts` (OPTIONS, GET, PATCH) — `2: requireRole`; `4: mutateDb, readDb`; `16: requireRole`; `19: readDb`; `35: requireRole`; `40: mutateDb`
- `app/api/transport/operations-calendar/route.ts` (GET) — `2: requireRole`; `3: readDb`; `11: requireRole`; `20: readDb`
- `app/api/transport/operations-calendar/students/[id]/route.ts` (GET, POST) — `4: requireRole`; `5: mutateDb, readDb`; `13: requireRole`; `18: readDb`; `46: requireRole`; `50: mutateDb`
- `app/api/transport/reports/route.ts` (OPTIONS, GET) — `2: requireRole`; `4: readDb`; `18: requireRole`; `21: readDb`
- `app/api/transport/routes/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `5: requireRole`; `9: mutateDb`; `10: pushActivity`; `11: pushNotification`; `12: readDb`; `25: requireRole`; `29: readDb`; `44: requireRole`; `50: mutateDb`; `149: pushActivity`; `155: pushNotification`; `169: requireRole`
- `app/api/transport/routes/route.ts` (OPTIONS, GET, POST) — `3: requireRole`; `5: readDb`; `13: requireRole`; `16: readDb`; `40: requireRole`
- `app/api/transport/schedule/[id]/route.ts` (OPTIONS, PUT, DELETE) — `2: requireRole`; `4: mutateDb, pushActivity`; `15: requireRole`; `21: mutateDb`; `35: pushActivity`; `52: requireRole`; `56: mutateDb`; `61: pushActivity`
- `app/api/transport/schedule/route.ts` (OPTIONS, GET, POST) — `3: requireRole`; `7: mutateDb`; `8: pushActivity`; `9: readDb`; `19: requireRole`; `22: readDb`; `52: requireRole`; `70: mutateDb`; `113: pushActivity`
- `app/api/transport/settings/route.ts` (OPTIONS, GET, PATCH, POST) — `2: requireRole`; `5: mutateDb, pushActivity, readDb`; `15: requireRole`; `18: readDb`; `34: requireRole`; `39: mutateDb`; `85: pushActivity`; `109: requireRole`; `127: mutateDb`; `135: pushActivity`
- `app/api/transport/students/[id]/route.ts` (OPTIONS, PUT) — `3: requireRole`; `5: mutateDb, pushActivity`; `17: requireRole`; `34: mutateDb`; `72: pushActivity`
- `app/api/transport/students/route.ts` (OPTIONS, GET, POST) — `5: requireRole`; `7: readDb`; `16: requireRole`; `19: readDb`; `67: requireRole`; `71: readDb`
- `app/api/transport/trips/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `2: requireRole`; `6: mutateDb`; `7: pushActivity`; `8: pushNotification`; `9: readDb`; `33: requireRole`; `37: readDb`; `58: requireRole`; `64: mutateDb`; `138: pushActivity`; `145: pushNotification`; `163: requireRole`; `167: mutateDb`; `171: pushActivity`
- `app/api/transport/trips/route.ts` (OPTIONS, GET, POST) — `2: requireRole`; `6: mutateDb`; `7: pushActivity`; `8: pushNotification`; `9: readDb`; `37: requireRole`; `40: readDb`; `72: requireRole`; `86: mutateDb`; `164: pushActivity`; `170: pushNotification`
- `app/api/trips/route.ts` (OPTIONS, POST) — `3: requireRole`; `5: mutateDb`; `17: requireRole`; `29: mutateDb`; `119: mutateDb`; `183: mutateDb`; `268: mutateDb`; `295: mutateDb`; `322: mutateDb`
- `app/api/users/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `2: requireRole`; `4: mutateDb, pushActivity, readDb`; `12: requireRole`; `16: readDb`; `35: requireRole`; `41: mutateDb`; `91: pushActivity`; `118: requireRole`; `122: mutateDb`; `133: pushActivity`
- `app/api/users/route.ts` (OPTIONS, GET, POST) — `2: requireRole`; `4: createUser, getUserByEmail, listUsers`; `14: requireRole`; `20: listUsers`; `42: requireRole`; `66: getUserByEmail`; `70: createUser`
- `app/api/vehicle-documents/[id]/files/[documentId]/route.ts` (GET, PATCH) — `2: requireRole`; `3: getVehicleDocumentFile, reviewVehicleDocument`; `11: requireRole`; `15: getVehicleDocumentFile`; `29: requireRole`; `34: reviewVehicleDocument`
- `app/api/vehicle-documents/[id]/route.ts` (GET, PUT, POST) — `2: requireRole`; `3: readDb`; `4: saveVehicleDocumentProfile, uploadVehicleDocument`; `12: requireRole`; `15: readDb`; `24: requireRole`; `27: saveVehicleDocumentProfile`; `32: requireRole`; `35: uploadVehicleDocument`
- `app/api/vehicle-documents/alerts/route.ts` (GET) — `2: requireRole`; `3: readDb`; `9: requireRole`; `11: readDb`
- `app/api/vehicle-documents/export/route.ts` (GET) — `2: requireRole`; `3: readDb`; `12: requireRole`; `19: readDb`
- `app/api/vehicle-documents/reminders/route.ts` (POST) — `3: runVehicleDocumentReminders`; `16: runVehicleDocumentReminders`
- `app/api/vehicle-documents/route.ts` (GET, POST) — `2: requireRole`; `3: readDb`; `4: saveVehicleDocumentProfile`; `11: requireRole`; `13: readDb`; `21: requireRole`; `24: saveVehicleDocumentProfile`
- `app/api/vehicle-repairs/route.ts` (GET, POST) — `5: requireRole`; `6: mutateDb, readDb`; `18: requireRole`; `21: readDb`; `34: fs.readFile`; `48: requireRole`; `101: fs.mkdir`; `104: fs.open`; `112: mutateDb`; `114: fs.unlink`
- `app/api/vehicles/[id]/route.ts` (OPTIONS, GET, PUT, DELETE) — `2: requireRole`; `4: mutateDb, pushActivity, pushNotification, readDb`; `11: requireRole`; `15: readDb`; `21: requireRole`; `27: readDb`; `35: mutateDb`; `77: pushActivity`; `83: pushNotification`; `97: requireRole`; `101: mutateDb`; `111: pushActivity`
- `app/api/vehicles/route.ts` (OPTIONS, GET, POST) — `3: requireRole`; `5: mutateDb, pushActivity, pushNotification, readDb`; `12: requireRole`; `15: readDb`; `32: requireRole`; `51: mutateDb`; `100: pushActivity`; `106: pushNotification`
- `app/driver/dashboard/page.tsx` — `2: currentProfile`; `8: currentProfile`
- `app/driver/layout.tsx` — `3: currentProfile`; `9: currentProfile`
- `app/driver/repair-complaints/page.tsx` — `2: currentProfile`; `5: currentProfile`
- `app/external-transport/bus-allocation/page.tsx` — `1: getSupervisorWorkspace`; `7: getSupervisorWorkspace`
- `app/external-transport/bus-operations/page.tsx` — `1: getSupervisorWorkspace`; `7: getSupervisorWorkspace`
- `app/external-transport/page.tsx` — `2: getSupervisorWorkspace`; `8: getSupervisorWorkspace`
- `app/external-transport/route-monitoring/page.tsx` — `1: getSupervisorWorkspace`; `7: getSupervisorWorkspace`
- `app/parent/dashboard/page.tsx` — `2: currentProfile`; `8: currentProfile`
- `app/transport/layout.tsx` — `3: currentProfile`; `4: readDb`; `11: currentProfile`; `19: readDb`
- `app/unauthorized/page.tsx` — `4: currentProfile`; `27: currentProfile`
- `instrumentation.ts` — `3: startVehicleDocumentReminders, startMonthlyTransportReports`; `7: startVehicleDocumentReminders`; `8: startMonthlyTransportReports`
- `lib/attendance/store.ts` — `3: mutateDb`; `133: saveAttendance`; `146: mutateDb`; `165: deleteAttendance`; `167: mutateDb`
- `lib/auth/session.ts` — `2: getUserById`; `9: getSessionUserFromRequest`; `14: getUserById`; `26: requireRole`; `30: getSessionUserFromRequest`
- `lib/db/index.ts` — `29: premia.json`; `33: fs.mkdirSync`; `37: readDb`; `42: writeDb`; `46: fs.readFileSync`; `62: writeDb`; `66: writeDb`; `69: fs.writeFileSync`; `73: fs.renameSync`; `83: fs.unlinkSync`; `88: mutateDb`; `89: readDb`; `93: writeDb`; `97: pushActivity`; `110: pushNotification`; `124: listUsers`; `125: readDb`; `128: getUserByEmail`; `130: readDb`; `134: getUserById`; `135: readDb`; `139: createUser`; `149: mutateDb`; `166: pushActivity`; `172: pushNotification`; `181: updateUser`; `182: mutateDb`; `200: getProfilesForSchool`; `201: readDb`; `214: getPickupDropData, readDb`; `303: getAlertsData`; `304: readDb`
- `lib/supabase/server.ts` — `6: getAlertsData`; `7: getPickupDropData`; `8: getProfilesForSchool`; `9: getUserById`; `73: getProfilesForSchool`; `77: getPickupDropData`; `79: getAlertsData`; `130: supabaseServer`; `170: currentProfile`; `177: getUserById`; `193: supabaseServer`
- `lib/transport/monthly-transport-report.ts` — `3: mutateDb, readDb`; `167: mutateDb`; `215: mutateDb`; `226: sendMonthlyTransportReport`; `236: runMonthlyTransportReports`; `238: readDb`; `245: sendMonthlyTransportReport`; `254: startMonthlyTransportReports`; `256: runMonthlyTransportReports`
- `lib/transport/student-import-store.ts` — `2: mutateDb, pushActivity`; `5: importStudentRows`; `8: mutateDb`; `29: pushActivity`
- `lib/transport/supervisor.ts` — `3: currentProfile`; `4: readDb`; `8: currentProfile`; `14: getSupervisorWorkspace`; `16: readDb`
- `lib/transport/vehicle-document-reminders.ts` — `2: mutateDb, readDb`; `20: readDb`; `35: readDb`; `58: mutateDb`; `73: runVehicleDocumentReminders`; `82: startVehicleDocumentReminders`; `85: runVehicleDocumentReminders`
- `lib/transport/vehicle-document-store.ts` — `6: mutateDb, readDb`; `56: saveVehicleDocumentProfile`; `83: mutateDb`; `156: uploadVehicleDocument`; `157: readDb`; `179: fs.mkdir`; `181: fs.writeFile`; `183: mutateDb`; `205: fs.unlink`; `210: getVehicleDocumentFile`; `211: readDb`; `215: fs.readFile`; `220: reviewVehicleDocument`; `225: mutateDb`
- `scripts/capture-all-screenshots.cjs` — `10: fs.readFileSync`; `30: premia.json`; `31: fs.readFileSync`; `34: fs.mkdirSync`
- `scripts/capture-attendance-modals.cjs` — `10: fs.readFileSync`; `30: premia.json`; `31: fs.readFileSync`; `34: fs.mkdirSync`
- `scripts/check-production.cjs` — `16: premia.json`; `19: fs.accessSync`; `20: fs.accessSync`; `21: fs.readFileSync`; `23: premia.json`
- `scripts/seed-admin.js` — `6: premia.json`; `21: fs.mkdirSync`; `27: fs.readFileSync`; `64: fs.writeFileSync`
- `scripts/seed-all-users.js` — `6: premia.json`; `34: fs.mkdirSync`; `40: fs.readFileSync`; `85: fs.writeFileSync`
- `scripts/seed-analysis-data.js` — `6: premia.json`; `7: fs.readFileSync`; `65: fs.readFileSync`; `67: fs.mkdirSync`; `69: fs.writeFileSync`; `71: fs.writeFileSync`; `72: fs.readFileSync`; `73: fs.renameSync`; `74: fs.writeFileSync`
- `scripts/seed-transport-admin.js` — `6: premia.json`; `33: fs.mkdirSync`; `39: fs.readFileSync`; `76: fs.writeFileSync`
- `scripts/test-driver-workflow.js` — `5: premia.json`; `52: fs.readFileSync`; `55: fs.writeFileSync`; `87: fs.readFileSync`
- `scripts/verify-attendance.cjs` — `17: fs.readFileSync`; `28: readDb, mutateDb`; `32: readDb`; `35: mutateDb`; `79: readDb`; `101: readDb`; `109: readDb`; `176: readDb`; `179: readDb`; `189: premia.json`; `190: fs.unlinkSync`
- `scripts/verify-external-transport-ui.cjs` — `6: fs.readFileSync`; `9: fs.readFileSync, premia.json`; `35: fs.mkdirSync`
- `scripts/verify-external-transport.cjs` — `8: fs.readFileSync`; `28: readDb`; `43: readDb, mutateDb, getUserById`; `87: getSessionUserFromRequest`; `105: getUserByEmail`; `166: pushActivity`; `179: getUserByEmail, createUser`; `300: pushActivity, pushNotification`
- `scripts/verify-project-cleanup.cjs` — `6: fs.readFileSync`; `12: fs.readFileSync, premia.json`; `16: readDb`; `18: readDb`; `19: readDb`
- `scripts/verify-role-retirement.cjs` — `7: fs.readFileSync`; `42: fs.readFileSync`; `43: fs.readFileSync`; `45: fs.readFileSync`; `46: fs.readFileSync`; `47: fs.readFileSync, premia.json`
- `scripts/verify-super-admin-navigation.js` — `6: fs.readFileSync`; `11: fs.readFileSync, premia.json`; `22: fs.mkdirSync`
