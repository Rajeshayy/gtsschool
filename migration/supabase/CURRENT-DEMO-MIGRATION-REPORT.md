# Completed DEMO migration

Target project is loepvqirejlkgsewzzkx. The exact direct PostgreSQL endpoint was checked with strict certificate and hostname validation. No old project was contacted during this import.

The first transaction inserted 537 records and reused zero. The second run inserted zero and verified/reused all 537 existing records. Neither run reported a conflict. The full-row comparator verified both source-mapped content and PostgreSQL defaults/generated fields.

## Approval and snapshot

- Project reference matched the explicit user approval.
- Source SHA-256 is e271c222ad50b16147c48bf80896f15c5f3c17358a475100bc4a6cc5110e2629.
- Final canonical plan SHA-256 is a4c14cd60208b0abf531356512de840d19342b9cdf7e8785438e5334c75c811c.
- Run ID is demo-a4c14cd60208b0abf531356512de840d19342b9cdf7e8785438e5334c75c811c.
- First commit time in UTC is 2026-12-02T09:50:24.106Z.
- Second completion time in UTC is 2026-12-02T09:53:31.459Z.

## Actual hosted records

| Table | Committed rows | DEMO rows |
| --- | ---: | ---: |
| activities | 15 | 15 |
| calendar_events | 1 | 1 |
| drivers | 3 | 3 |
| fuel_logs | 3 | 3 |
| legacy_attendance | 120 | 120 |
| maintenance_jobs | 3 | 3 |
| notifications | 1 | 1 |
| pre_trip_checks | 60 | 60 |
| route_assignment_history | 3 | 3 |
| route_pickup_points | 4 | 4 |
| routes | 3 | 3 |
| school_transport_settings | 1 | 1 |
| schools | 1 | 1 |
| student_transport_states | 35 | 35 |
| students | 35 | 35 |
| transport_schedules | 6 | 6 |
| trip_student_logs | 180 | 180 |
| trips | 60 | 60 |
| vehicles | 3 | 3 |
| Total | 537 | 537 |

The complete verification JSON lists counts for all 52 transport tables. The remaining 33 tables are empty. Every committed row carries source_classification=demo and details.dataClassification=demo.

## Data and security verification

- Independent read-only repeatable-read verification matched all 537 stored rows and original/composite IDs to the approved plan and the source-row ledger.
- All 136 foreign keys were validated and checked for orphan rows. Zero orphans were found.
- The import run ledger contains exactly one loaded run and 537 matching source entries. Source paths, target tables, target IDs and row checksums match.
- All 52 transport tables remain present with RLS enabled and forced.
- No app_users, app_user_credentials or document_objects records were imported. Development credentials and private documents remain excluded.
- All 203 quarantined entries and nine archive-only entries remain excluded. Every stored transport row matches an approved candidate, and every table outside the 19 candidate targets remains empty.
- The source eligibility summary has 538 entries because one settings entry is embedded in its parent row. This yields 537 inserts.
- Every one of the seven original data files matches its pre-import SHA-256 in the backup manifest.

## Diagnostics

The first independent verification attempt encountered a client-side metadata decoding error for PostgreSQL name[] while reading foreign-key column names. The verification query was corrected to request text[]. The corrected full read-only verification passed. This diagnostic did not change records or affect either import transaction.

## Application and recovery

AUTH_MODE, API routes, frontend behavior and runtime feature flags were not changed. This phase loads classified demo data only. Existing application persistence remains governed by the current JSON-backed configuration.

The original backups are preserved. A safe re-execution verifies all fields and refuses conflicts. If recovery is needed, retain the import ledger and backup checksums for reconciliation. No automatic deletion or overwrite recovery was performed.

## Evidence files

- CURRENT-DEMO-FIRST-RUN.json
- CURRENT-DEMO-SECOND-RUN.json
- CURRENT-DEMO-HOSTED-VERIFICATION.json
- CURRENT-DEMO-APPROVAL.json
- verify-current-import.cjs performs the independent read-only content, ledger, classification, relationship and source-file verification.
