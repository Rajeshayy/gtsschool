# Premia Academy School Transport Portal

Client walkthrough and technical reference · Operated by Goutham Transport Solutions LLP

## 1. Project starting point

The portal connects school transport planning, daily bus operations, parent communication, maintenance, and reporting. During a client walkthrough, follow one student on one route from setup through a completed trip. The same route, vehicle, driver, and student records carry through the planner, driver manifest, parent view, and operations report.

| Starting point | What it does |
|---|---|
| `portal/package.json` | Defines the Next.js App Router application, React and TypeScript dependencies, and development commands. |
| `app/layout.tsx` | Establishes the shared document and styling. Each workspace then supplies its own navigation and layout. |
| `middleware.ts` | Handles session checks, protected page access, and the supervisor allowlist. API handlers implement their own authorization. |
| `/login` | Public sign-in screen and the practical starting point for a demonstration. |
| `/` | Staff Today workspace for school operations, with role-dependent handling for other signed-in users. |
| `lib/db/index.ts` | Reads and writes the operational store, and derives pickup/drop reporting rows. |

To run the checkout locally:

1. Open a terminal in the `portal` directory and run `npm ci`.
2. Use `.env.example` as the template for `.env.local`. For the local authentication path, use `AUTH_MODE=local` and set a distinct `SESSION_SECRET`. Use a strong, explicitly configured secret for deployment.
3. Keep the authorized dataset and uploads in a writable `data` directory. On a missing data file, the app initializes its default dataset. Preserve the supplied data when running against the existing checkout.
4. Run `npm run dev` and open `http://localhost:3000/login`. Sign in using a provisioned account for the role being demonstrated.
5. Use `npm run typecheck` and `npm run lint` for source checks. For a production-style run use `npm run build` followed by `npm start`.

The app has **71 page routes**. Those comprise **69 screen routes** and **2 redirect-only routes**. The app also defines a shared 404 screen. There are **73 API route files**, including three authentication aliases, plus **one non-API CSV route**. Finance and HR URLs return 404 through middleware.

## 2. User roles and access

| Role | Sign-in destination | Responsibilities and boundaries |
|---|---|---|
| Super Admin · `admin` | `/admin/dashboard` | Oversees school and transport operations, manages accounts and settings, and can access the transport and supervisor workspaces. Several driver and parent routes explicitly accept admin access. |
| Transport Admin · `transport_admin` | `/transport/dashboard` | Manages fleet, driver and student records, routes, schedules, trips, tracking, alerts, reports, and supervisor accounts. Can access the supervisor workspace. |
| Transport Supervisor · `transport_supervisor` | `/external-transport` | Reviews allocations, route progress, bus operations, tracking, and a limited student directory. Can manage repair complaints and record vehicle repairs within its scoped workspace. |
| School Operations · `ops` | `/` | Uses the staff operations workspace and its permitted fleet, safety, routing, and reporting tools. Staff settings and people management are admin-only. |
| Driver · `driver` | `/driver/dashboard` | Works with assigned vehicle and route, runs trips, marks student transport attendance, reviews notifications, and raises vehicle repair complaints. |
| Parent · `parent` | `/parent/dashboard` | Links a child using the registered contact number and sees that child's transport details. Can submit absence or pickup changes, save a pickup location, and raise complaints. |

An enabled account and the required role govern workspace access. The public registration handler accepts parent, operations, and driver accounts. Super Admin and Transport Admin accounts require provisioning. Supervisor accounts are provisioned through Transport Supervisor management. Students and attendants appear as operational records or assignments.

## 3. Page inventory

### Public and access screens · 3

| URL | Purpose and functionality |
|---|---|
| `/login` | Authenticates with email or supported driver credentials and opens the role's workspace. |
| `/register` | Validates self-registration details and creates an eligible local account. |
| `/unauthorized` | Explains the access restriction and links to sign-in or the user's dashboard. |

### School operations · 22

| URL | Purpose and functionality |
|---|---|
| `/` | Today workspace with fleet activity, trips, alerts, briefing, calendar context, and substitution actions. |
| `/insights` | Reviews trends and transport performance indicators drawn from operational history. |
| `/daily-report` | Builds or reviews the daily arrival report and timing exceptions. |
| `/pickup-drop` | Filters student pickup/drop results by date, shift, and route, and offers CSV export. |
| `/calendar` | Reviews and manages school events and holidays affecting transport. |
| `/live` | Shows operating routes and vehicles on the live map. |
| `/rfid` | Reviews attendance taps and handles card issue, lost-state changes, and replacement. |
| `/alerts` | Reviews safety and operational alerts and their handling state. |
| `/complaints` | Reviews parent transport complaints, notes, and resolution status. |
| `/students` | Manages student transport records, stop assignment, and home locations. |
| `/routes` | Manages routes, ordered stops, and pickup/drop timings. |
| `/routing` | Saves planning requirements, links to manual route editing, and generates a preview from existing route, stop, and assignment data. |
| `/notices` | Creates and manages school transport broadcasts and notices. |
| `/allocation` | Reviews bus availability and assigns a bus to a route. |
| `/checks` | Reviews pre-trip vehicle check results and exceptions. |
| `/gps` | Reviews AIS-140 device and telemetry information and offers an overspeed simulation. |
| `/expiry` | Surfaces vehicle and driver document expiry dates and approaching renewals. |
| `/vehicles` | Manages buses and vans, fleet status, and vehicle details. |
| `/drivers` | Manages drivers and attender assignments and reviews licensing details. |
| `/fuel` | Reviews and records fuel activity and maintenance jobs. |
| `/settings` | Updates school profile data and alert thresholds, with admin access. |
| `/people` | Manages school people and access, with admin access. |

### Super Admin · 12

All URLs in this table are under `/admin`.

| URL suffix | Purpose and functionality |
|---|---|
| root | Redirects to the admin dashboard. |
| `/dashboard` | Command center for operational indicators, route capacity, recent activity, and management shortcuts. |
| `/users` | Lists and manages login accounts, roles, and account status. |
| `/vehicles` | Manages vehicle inventory and operating records. |
| `/drivers` | Manages driver profiles, assignments, and licence details. |
| `/students` | Manages student transport records, route assignments, and pickup locations. |
| `/routes` | Maintains routes, stops, timings, and assignments. |
| `/trips` | Reviews and manages scheduled and operational trips. |
| `/tracking` | Reviews live fleet and trip tracking information. |
| `/notifications` | Reviews and marks system notifications read. |
| `/reports` | Reviews transport analytics and operating reports. |
| `/settings` | Manages school and administration preferences. |

### Transport administration · 16

All URLs in this table are under `/transport`.

| URL suffix | Purpose and functionality |
|---|---|
| root | Redirects to the transport dashboard. |
| `/dashboard` | Department overview of current fleet, trips, routes, and key indicators. |
| `/buses` | Manages buses, identifiers, assignments, availability, and operating status. |
| `/drivers` | Manages driver profiles, login credentials, assignments, documents, and attendance details. |
| `/students` | Manages transport enrolment, route and pickup details, and attendance views. |
| `/routes` | Creates and edits routes, stops, timing, and vehicle assignments. |
| `/schedule` | Creates and manages transport timetable entries. |
| `/trips` | Plans and manages trips, status, and assigned resources. |
| `/tracking` | Displays the fleet map, route stops, and latest known bus positions. |
| `/alerts` | Reviews and updates alerts and incidents. |
| `/notifications` | Reviews transport notifications and updates read state. |
| `/reports` | Reviews transport KPIs and filtered operational analytics. |
| `/settings` | Manages department configuration and rules. |
| `/external-users` | Provisions and manages supervisor accounts and associated documents. |
| `/repair-complaints` | Reviews driver-submitted repair complaints and updates their status. |
| `/vehicle-repair` | Records repair work and bill files and reviews saved repairs. |

### Driver · 9

All URLs in this table are under `/driver`.

| URL suffix | Purpose and functionality |
|---|---|
| `/dashboard` | Runs the trip workflow. Shows today's assignment, pre-trip checks, student manifest, manual/card attendance controls where supported, and SOS. |
| `/my-bus` | Shows assigned vehicle and its relevant operational details. |
| `/my-route` | Shows assigned route, stops, and pickup/drop timing. |
| `/trips` | Shows the driver's trip history and trip details. |
| `/attendance` | Shows the student manifest and transport attendance records. |
| `/notifications` | Shows the driver's notifications and alerts. |
| `/profile` | Shows or edits permitted driver profile and credential fields. |
| `/settings` | Shows a helpdesk directory and audio/voice preference controls. The controls use page-local state and the Save action displays a confirmation. |
| `/repair-complaints` | Files and reviews the driver's vehicle repair complaints. |

### Transport Supervisor · 8

All URLs in this table are under `/external-transport`.

| URL suffix | Purpose and functionality |
|---|---|
| root | Summarizes fleet allocation, active routes, trips, and workspace shortcuts. |
| `/bus-allocation` | Shows buses, assigned drivers, routes, and allocation status. |
| `/route-monitoring` | Shows route-by-route departures, arrivals, and trip progress. |
| `/bus-operations` | Shows vehicle service status, today's trip activity, and tracking recency. |
| `/tracking` | Shows route stops, buses, and the latest tracking signal. |
| `/student-directory` | Shows a limited transport directory with student, class, and route details. |
| `/repair-complaints` | Reviews driver complaints and changes permitted repair statuses. |
| `/vehicle-repair` | Saves vehicle repair work and attachments and reviews historical entries. |

### Parent · 1

| URL | Purpose and functionality |
|---|---|
| `/parent/dashboard` | Links children, shows trip and stop information and notices, and lets parents report absence or alternate pickup, save a pickup location, and raise complaints. Includes English, Hindi, and Telugu interface options where implemented. |

## 4. Workflows and data flow diagrams

### A. Sign-in and authorization

1. The user submits credentials from `/login` to `POST /api/auth/login`.
2. The handler resolves the account, validates the credentials and active state, and evaluates the configured role and driver details where applicable.
3. The handler issues an HTTP-only signed session cookie and returns the role's destination. The client opens that workspace.
4. Middleware checks protected page requests. Each protected operational handler checks the session and required role or applicable ownership scope before accessing records.

```mermaid
flowchart LR
  A["1. Sign-in form"] --> B["2. Auth login handler"]
  B --> C["Local account and driver records"]
  C --> B
  B --> D["3. Signed cookie and role destination"]
  D --> E["4. Middleware and workspace"]
  E --> F["API session, role and record checks"]
  F --> G["Scoped response or access error"]
```

### B. Configure fleet, route, student, and schedule

1. Open Buses and Drivers in transport administration and create or verify active resources.
2. Create the route, specify stop order and shift times, and assign the vehicle or driver where supported.
3. Create or update the student, choose the route and stop, and set the pickup location where needed. Retain the registered parent contact for linking.
4. Create schedule entries or a dated trip. Review route, date, shift, bus, driver, and capacity before the run.
5. Confirm the assignment in the supervisor allocation or monitoring view and check the driver-facing manifest.

```mermaid
flowchart LR
  A["1. Bus and driver records"] --> B["2. Route and ordered stops"]
  B --> C["3. Student route and pickup"]
  B --> D["4. Schedule or dated trip"]
  C --> E["5. Driver manifest"]
  D --> E
  D --> F["Supervisor and admin views"]
```

### C. Pre-trip check, attendance, and trip completion

1. The driver opens the dashboard and selects the trip or shift. The portal loads assignment, route, student, and leave context.
2. The driver records the pre-trip checklist through `/api/checks` and starts the run through the `start` action on `/api/trips`.
3. The driver records boarding, drop-off, absence, or other available outcomes. Manual actions use `/api/trips`. Card taps use `/api/rfid` where enabled.
4. The handler updates the per-student trip log and, for RFID events, the tap collection. The dashboard can flag students whose boarding lacks a corresponding drop record.
5. The driver ends the trip. Reports combine trip times and attendance with routes, planned stop times, and leave notices.

```mermaid
sequenceDiagram
  participant D as Driver dashboard
  participant A as Trip, check and RFID APIs
  participant J as Operational JSON store
  participant R as Pickup and drop report
  D->>A: 1. Load assignment and manifest
  A->>J: Read route, students, trip and leaves
  D->>A: 2. Save checklist and start trip
  A->>J: Save check and trip start
  D->>A: 3. Mark student or submit card tap
  A->>J: 4. Save trip log and tap where applicable
  D->>A: 5. End trip
  A->>J: Save completion state
  R->>J: Derive student outcomes and timing from records
```

### D. GPS, safety, and exceptions

1. An authorized client submits a location through `POST /api/tracking/location`. The handler resolves the vehicle and applicable trip or assignment, validates coordinates, and persists tracking data.
2. The fleet map reads `GET /api/tracking/buses` and uses vehicle, route, stop, and last-signal information. A separate bus endpoint supports a scoped individual lookup.
3. Configured speed checks can create an overspeed alert. The staff GPS screen also includes a simulation. The driver SOS uses an explicit trip action.
4. Operations staff review alerts and acknowledge or resolve incidents through the applicable workflow. A substitute assignment can keep a route running if a vehicle or driver is unavailable.

```mermaid
flowchart LR
  A["1. Authorized location update"] --> B["Tracking handler"]
  B --> C["Tracking logs and vehicle state"]
  C --> D["2. Fleet or individual vehicle read"]
  D --> E["Map and signal age"]
  B --> F["3. Threshold alert"]
  G["Driver SOS"] --> F
  F --> H["4. Staff review, response and resolution"]
```

### E. Parent linking, absence, and communication

1. The parent signs in and submits the phone number registered with the school through `/api/parent/link`.
2. The portal resolves linked student records and presents relevant routes, stops, trip updates, and notices. Parent-facing data is scoped to the account's child records.
3. An absence, parent pickup, or parent drop is recorded in `leaves` with student, date range, applicable shift, and reason. The driver manifest and reports use the request.
4. A parent transport complaint is stored independently of vehicle repair complaints. Staff can review the complaint and update its lifecycle or notes.
5. The GTS assistant uses application rules to answer supported queries and can change leave data for matched requests. A demonstration of those commands should use demo records.

```mermaid
flowchart LR
  A["1. Parent and registered number"] --> B["Link child records"]
  B --> C["2. Scoped parent dashboard"]
  C --> D["3. Absence or alternate pickup"]
  D --> E["Leaves collection"]
  E --> F["Driver manifest and reports"]
  C --> G["4. Parent complaint"]
  G --> H["Staff review and response"]
  C --> I["5. Assistant rules and supported actions"]
```

### F. Repair complaint, repair record, and attachments

1. The driver submits a vehicle repair complaint. The server associates it with the authorized driver's context.
2. Transport staff or an authorized supervisor reviews the queue and updates the complaint status through the repair complaints API.
3. Authorized staff can also create a vehicle repair record and attach bill files through a multipart form.
4. Record and attachment metadata live in the operational data. File bytes live under the relevant data subdirectory and are served through authenticated handlers. The repair complaint and repair record use separate collections.

```mermaid
flowchart LR
  A["1. Driver repair complaint"] --> B["Repair complaints collection"]
  B --> C["2. Staff review and status update"]
  D["3. Vehicle repair form and bill"] --> E["Vehicle repairs API"]
  E --> F["4. Repair and file metadata in JSON"]
  E --> G["Bill files in local storage"]
  F --> H["Repair history and scoped download"]
  G --> H
```

### G. Reports and exports

1. Staff select a date, AM/PM shift, and optionally a route on the pickup/drop report.
2. The application combines active students, route and stop timing, vehicle assignment, trip logs, and relevant leave notices.
3. Derived statuses distinguish scheduled, waiting, boarded, reached or dropped, absent, returned, and incomplete attendance. The application calculates ride time and minutes late when the required timestamps exist.
4. The export endpoint reads the matching reporting view and returns CSV. The local compatibility layer supports the reporting view. Daily arrival and management reporting are separate views of related operational data.

```mermaid
flowchart LR
  A["1. Date, shift and route filters"] --> B["2. Combine operational records"]
  B --> C["3. Derive student status and timing"]
  C --> D["Pickup and drop screen"]
  C --> E["4. CSV export"]
```

### H. Account onboarding and supervisor document access

1. An eligible public user submits registration details. The handler validates the role, required fields, password and confirmation, and duplicate email before storing the new account with a password hash.
2. To add a supervisor, a Transport Admin or Super Admin opens Transport Supervisor management and submits identity details, credentials, and any applicable documents. The server validates the form, stores the account and document metadata, and writes attachments to the supervisor document area.
3. The supervisor signs in and opens the restricted workspace. Account activation or status updates are handled by the Transport Supervisor management page.
4. Authorized management users request an attachment through the supervisor document handler. It resolves the requested document within the account's metadata before returning bytes.

```mermaid
flowchart LR
  A["1. Eligible public registration"] --> B["Validated account and password hash"]
  C["2. Authorized supervisor provisioning"] --> D["Supervisor account and metadata"]
  C --> E["Supervisor documents on disk"]
  D --> F["3. Signed session and restricted workspace"]
  D --> G["4. Authorized document request"]
  E --> G
```

## 5. Storage architecture and relationships

The primary operational store is `data/premia.json`. Its typed contract is `DbSchema` in `lib/db/types.ts`. Handlers read the JSON, validate and mutate the relevant records, and save by writing a temporary file and renaming it over the store. Relationships use IDs and application logic. File replacement does not provide database transaction isolation across workers, so persistent single-writer deployment and backup arrangements matter for the supplied architecture.

The Supabase integration provides configured authentication and profile fallback for applicable page flows, plus a query interface for the reporting export. The local compatibility layer supplies `profiles` and `v_pickup_drop` operations from local data. The checkout contains no SQL migration files that define an external production schema or its access policies. The local and Supabase paths should be verified against the intended deployment configuration before a handoff.

| File area under `data/` | Content |
|---|---|
| `premia.json` | Operational records, account hashes, and attachment metadata. |
| `driver-documents/` | Uploaded driver identity and licence document files. |
| `external-transport-documents/` | Uploaded supervisor account documents. |
| `vehicle-repair-bills/` | Uploaded repair bill files. |

```mermaid
flowchart TD
  SCHOOL["School configuration and school IDs"] --> USERS["Users"]
  VEH["Vehicle"] --> ROUTE["Route and embedded stops"]
  DRIVER["Driver"] --> VEH
  ROUTE --> STUDENT["Student and assigned stop"]
  USERS -->|"Parent user ID or registered contact"| STUDENT
  ROUTE --> TRIP["Trip by date and AM or PM shift"]
  VEH --> TRIP
  DRIVER --> TRIP
  STUDENT --> LOG["Per-student trip log"]
  TRIP --> LOG
  STUDENT --> LEAVE["Leave or alternate pickup"]
  VEH --> TRACK["Telemetry and tracking"]
  VEH --> MAINT["Maintenance and repair records"]
  LOG --> REPORT["Pickup and drop reporting"]
  LEAVE --> REPORT
```

Key modelling distinctions include embedded route stops and a trip's log keyed by student ID. RFID taps, live tracking points, and administrative attendance have separate records. Operational dates use India Standard Time where the school-day helpers apply. Driver and supervisor identity documents and student home locations are sensitive operational data and should stay out of client demo exports unless authorized.

## 6. Notes for a client presentation

- **Start with the dispatch question.** “Which bus, driver, and stop does this student use today?” Open the transport dashboard and follow one assignment to its route and manifest.
- **Show how one action reaches another role.** Record a test absence as a parent, open the driver manifest, then show the resulting student status in the pickup/drop report.
- **Explain the meaning of the map.** A pin reflects the latest saved position. Point to the timestamp or signal age when explaining whether a bus is currently reporting.
- **Make operational states concrete.** A planned route defines stops and times, a schedule introduces timing for service, and a trip records a dated run with operational status and attendance.
- **Explain repair tracking in two steps.** A complaint captures a reported vehicle issue. A repair record captures work performed and can include the bill.
- **Set feature expectations from the code.** RFID behavior depends on available device or input support. The GPS simulation demonstrates the alert flow. The GTS assistant uses application rules and scoped records. The routing preview summarizes the current route plan, so demonstrate manual editing for changes to stops and timing.
- **Close with the outcome.** Show how supervisors see operational exceptions while parents see updates relevant to their linked children. End with the filtered report or CSV.

## 7. Technical reference

The inventories below are mapped to the current checkout. Route templates use `[id]` and similar names for path parameters. Where an endpoint serves multiple purposes, check the linked handler for the request body, action selector, status codes, and limits. Business methods are listed alongside OPTIONS when defined. Common protected handler responses use a `success` flag with data or an error message. CSV and file downloads use their own response formats.


### API and export inventory

| URL | Methods | Purpose | Implementation |
|---|---|---|---|
| `/pickup-drop/export` | GET | Export the pickup and drop report as CSV. | [Handler](app/%28app%29/pickup-drop/export/route.ts) |
| `/api/admin/dashboard` | GET | Read command-center aggregates and recent activity. | [Handler](app/api/admin/dashboard/route.ts) |
| `/api/admin/notifications` | GET, PATCH, OPTIONS | List or mark notifications read. | [Handler](app/api/admin/notifications/route.ts) |
| `/api/admin/reports` | GET, OPTIONS | Read Super Admin reports. | [Handler](app/api/admin/reports/route.ts) |
| `/api/admin/settings` | GET, POST, PATCH, OPTIONS | Read or change administrative settings and supported actions. | [Handler](app/api/admin/settings/route.ts) |
| `/api/admin/tracking` | GET, OPTIONS | Read tracking information for the admin view. | [Handler](app/api/admin/tracking/route.ts) |
| `/api/admin/trips` | GET, POST, PUT, DELETE, OPTIONS | List, create, update or remove trips. | [Handler](app/api/admin/trips/route.ts) |
| `/api/ai` | POST, OPTIONS | Process a supported assistant query and perform matched actions where applicable. | [Handler](app/api/ai/route.ts) |
| `/api/allocation` | POST, OPTIONS | Allocate a vehicle to a route. | [Handler](app/api/allocation/route.ts) |
| `/api/attendance/[personType]/[id]` | GET | Fetch attendance details for the specified person type and ID. | [Handler](app/api/attendance/%5BpersonType%5D/%5Bid%5D/route.ts) |
| `/api/auth/login` | POST, OPTIONS | Sign-in, public registration, session identity, and sign-out. | [Handler](app/api/auth/login/route.ts) |
| `/api/auth/logout` | GET, POST, OPTIONS | Sign-in, public registration, session identity, and sign-out. | [Handler](app/api/auth/logout/route.ts) |
| `/api/auth/me` | GET, OPTIONS | Sign-in, public registration, session identity, and sign-out. | [Handler](app/api/auth/me/route.ts) |
| `/api/auth/register` | POST, OPTIONS | Sign-in, public registration, session identity, and sign-out. | [Handler](app/api/auth/register/route.ts) |
| `/api/calendar` | POST, DELETE, OPTIONS | Create or remove school calendar entries. | [Handler](app/api/calendar/route.ts) |
| `/api/checks` | POST, OPTIONS | Store the pre-trip checklist. | [Handler](app/api/checks/route.ts) |
| `/api/complaints` | POST, PATCH, OPTIONS | Submit and update parent transport complaints. | [Handler](app/api/complaints/route.ts) |
| `/api/driver-documents/[id]` | GET, POST | Upload and retrieve a driver document. | [Handler](app/api/driver-documents/%5Bid%5D/route.ts) |
| `/api/driver/bus` | POST, OPTIONS | Read or update driver profile details, or manage supported assigned bus actions. | [Handler](app/api/driver/bus/route.ts) |
| `/api/driver/me` | GET, PUT, OPTIONS | Read or update driver profile details, or manage supported assigned bus actions. | [Handler](app/api/driver/me/route.ts) |
| `/api/drivers/[id]` | GET, PUT, DELETE, OPTIONS | Manage driver master records. | [Handler](app/api/drivers/%5Bid%5D/route.ts) |
| `/api/drivers` | GET, POST, OPTIONS | Manage driver master records. | [Handler](app/api/drivers/route.ts) |
| `/api/external-transport/students` | GET | Limited student directory for the supervisor workspace. | [Handler](app/api/external-transport/students/route.ts) |
| `/api/fleet` | POST, PATCH, OPTIONS | Handle staff fleet actions including fuel, maintenance and simulated operational events. | [Handler](app/api/fleet/route.ts) |
| `/api/leaves` | POST, DELETE, OPTIONS | Create or cancel student transport absence or alternate pickup records. | [Handler](app/api/leaves/route.ts) |
| `/api/login` | POST, OPTIONS | Compatibility alias for sign-in. | [Handler](app/api/login/route.ts) |
| `/api/logout` | GET, POST, OPTIONS | Compatibility alias for sign-out. | [Handler](app/api/logout/route.ts) |
| `/api/notices` | POST, PATCH, OPTIONS | Create and update transport broadcasts. | [Handler](app/api/notices/route.ts) |
| `/api/notifications` | GET, PATCH | Read notifications or update their read state. | [Handler](app/api/notifications/route.ts) |
| `/api/parent/link` | POST, OPTIONS | Link the parent account to applicable student records. | [Handler](app/api/parent/link/route.ts) |
| `/api/parents/[id]` | PUT, OPTIONS | Manage parent account records. | [Handler](app/api/parents/%5Bid%5D/route.ts) |
| `/api/parents` | GET, POST, OPTIONS | Manage parent account records. | [Handler](app/api/parents/route.ts) |
| `/api/people` | GET, POST, PATCH, OPTIONS | List, create or update staff workspace accounts. | [Handler](app/api/people/route.ts) |
| `/api/portal` | GET, OPTIONS | Read the scoped data required by driver or parent portal views. | [Handler](app/api/portal/route.ts) |
| `/api/register` | POST, OPTIONS | Compatibility alias for registration. | [Handler](app/api/register/route.ts) |
| `/api/repair-complaints` | GET, POST, PATCH | Driver complaint submission and scoped list or workflow updates. | [Handler](app/api/repair-complaints/route.ts) |
| `/api/reports` | POST, OPTIONS | Generate daily reporting data. | [Handler](app/api/reports/route.ts) |
| `/api/rfid` | POST, PATCH, OPTIONS | Record transport card taps or administer card state. | [Handler](app/api/rfid/route.ts) |
| `/api/routes/[id]` | GET, PUT, DELETE, OPTIONS | Manage routes and stops. | [Handler](app/api/routes/%5Bid%5D/route.ts) |
| `/api/routes` | GET, POST, OPTIONS | Manage routes and stops. | [Handler](app/api/routes/route.ts) |
| `/api/settings` | GET, PATCH, OPTIONS | Read or update general school settings. | [Handler](app/api/settings/route.ts) |
| `/api/student-routes/[id]/pickups` | POST | Read or save student route assignments and saved pickup locations. | [Handler](app/api/student-routes/%5Bid%5D/pickups/route.ts) |
| `/api/student-routes` | GET, POST | Read or save student route assignments and saved pickup locations. | [Handler](app/api/student-routes/route.ts) |
| `/api/students/[id]` | GET, PUT, DELETE, OPTIONS | Manage student transport records. | [Handler](app/api/students/%5Bid%5D/route.ts) |
| `/api/students` | GET, POST, PATCH, OPTIONS | Manage student transport records. | [Handler](app/api/students/route.ts) |
| `/api/substitute` | POST, OPTIONS | Apply a substitute transport assignment. | [Handler](app/api/substitute/route.ts) |
| `/api/tracking/bus/[id]` | GET, OPTIONS | Read fleet or individual bus positions, or ingest a location update. | [Handler](app/api/tracking/bus/%5Bid%5D/route.ts) |
| `/api/tracking/buses` | GET, OPTIONS | Read fleet or individual bus positions, or ingest a location update. | [Handler](app/api/tracking/buses/route.ts) |
| `/api/tracking/location` | POST, OPTIONS | Read fleet or individual bus positions, or ingest a location update. | [Handler](app/api/tracking/location/route.ts) |
| `/api/transport/alerts` | GET, PATCH, OPTIONS | List and update operational alerts. | [Handler](app/api/transport/alerts/route.ts) |
| `/api/transport/buses/[id]` | GET, PUT, DELETE, OPTIONS | List, create, retrieve, update or remove bus records. | [Handler](app/api/transport/buses/%5Bid%5D/route.ts) |
| `/api/transport/buses` | GET, POST, OPTIONS | List, create, retrieve, update or remove bus records. | [Handler](app/api/transport/buses/route.ts) |
| `/api/transport/dashboard` | GET, OPTIONS | Read transport dashboard metrics. | [Handler](app/api/transport/dashboard/route.ts) |
| `/api/transport/drivers/[id]` | GET, PUT, DELETE, OPTIONS | List and maintain driver or driver login records. | [Handler](app/api/transport/drivers/%5Bid%5D/route.ts) |
| `/api/transport/drivers` | GET, POST, OPTIONS | List and maintain driver or driver login records. | [Handler](app/api/transport/drivers/route.ts) |
| `/api/transport/external-users/[id]/documents` | GET | List, create or update supervisor accounts, or download a permitted supervisor document. | [Handler](app/api/transport/external-users/%5Bid%5D/documents/route.ts) |
| `/api/transport/external-users` | GET, POST, PATCH | List, create or update supervisor accounts, or download a permitted supervisor document. | [Handler](app/api/transport/external-users/route.ts) |
| `/api/transport/notifications` | GET, PATCH, OPTIONS | List department notifications and update read status. | [Handler](app/api/transport/notifications/route.ts) |
| `/api/transport/reports` | GET, OPTIONS | Return transport analytics and filtered reports. | [Handler](app/api/transport/reports/route.ts) |
| `/api/transport/routes/[id]` | GET, PUT, DELETE, OPTIONS | List and maintain routes with stops and assignments. | [Handler](app/api/transport/routes/%5Bid%5D/route.ts) |
| `/api/transport/routes` | GET, POST, OPTIONS | List and maintain routes with stops and assignments. | [Handler](app/api/transport/routes/route.ts) |
| `/api/transport/schedule/[id]` | PUT, DELETE, OPTIONS | List or manage schedule entries. | [Handler](app/api/transport/schedule/%5Bid%5D/route.ts) |
| `/api/transport/schedule` | GET, POST, OPTIONS | List or manage schedule entries. | [Handler](app/api/transport/schedule/route.ts) |
| `/api/transport/settings` | GET, POST, PATCH, OPTIONS | Read or change department settings and supported administrative actions. | [Handler](app/api/transport/settings/route.ts) |
| `/api/transport/students/[id]` | PUT, OPTIONS | List, add or update student transport records. | [Handler](app/api/transport/students/%5Bid%5D/route.ts) |
| `/api/transport/students` | GET, POST, OPTIONS | List, add or update student transport records. | [Handler](app/api/transport/students/route.ts) |
| `/api/transport/trips/[id]` | GET, PUT, DELETE, OPTIONS | List and manage dated transport trips. | [Handler](app/api/transport/trips/%5Bid%5D/route.ts) |
| `/api/transport/trips` | GET, POST, OPTIONS | List and manage dated transport trips. | [Handler](app/api/transport/trips/route.ts) |
| `/api/trips` | POST, OPTIONS | Apply driver trip lifecycle, attendance, SOS, or stop GPS actions. | [Handler](app/api/trips/route.ts) |
| `/api/users/[id]` | GET, PUT, DELETE, OPTIONS | Manage user accounts. | [Handler](app/api/users/%5Bid%5D/route.ts) |
| `/api/users` | GET, POST, OPTIONS | Manage user accounts. | [Handler](app/api/users/route.ts) |
| `/api/vehicle-repairs` | GET, POST | List and save repairs. GET can also serve a matching bill file. | [Handler](app/api/vehicle-repairs/route.ts) |
| `/api/vehicles/[id]` | GET, PUT, DELETE, OPTIONS | Manage fleet master records. | [Handler](app/api/vehicles/%5Bid%5D/route.ts) |
| `/api/vehicles` | GET, POST, OPTIONS | Manage fleet master records. | [Handler](app/api/vehicles/route.ts) |

### Operational collections and field dictionary

The first table lists all top-level collections and objects. The remaining tables expand the record shapes and embedded types. See the linked definitions for union values and constraints implemented by handlers.

#### DbSchema

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `repairComplaints` | Required | `import("../transport/repair-complaints").RepairComplaintRecord[]` |
| `vehicleRepairs` | Required | `(import("../transport/vehicle-repairs").VehicleRepair & { schoolId: string })[]` |
| `users` | Required | `UserRecord[]` |
| `school` | Required | `SchoolConfig` |
| `vehicles` | Required | `VehicleRecord[]` |
| `drivers` | Required | `DriverRecord[]` |
| `routes` | Required | `RouteRecord[]` |
| `students` | Required | `StudentRecord[]` |
| `checks` | Required | `PreTripCheckRecord[]` |
| `trips` | Required | `TripRecord[]` |
| `leaves` | Required | `LeaveRecord[]` |
| `calendar` | Required | `CalendarEventRecord[]` |
| `notices` | Required | `NoticeRecord[]` |
| `complaints` | Required | `ComplaintRecord[]` |
| `fuel` | Required | `FuelLogRecord[]` |
| `jobs` | Required | `MaintenanceJobRecord[]` |
| `taps` | Required | `RfidTapRecord[]` |
| `telemetry` | Required | `TelemetryRecord[]` |
| `substitutes` | Required | `SubstituteRecord[]` |
| `reports` | Required | `DailyReportRecord[]` |
| `alerts` | Required | `AlertRecord[]` |
| `pickupDrop` | Required | `PdRow[]` |
| `activities` | Optional | `ActivityRecord[]` |
| `notifications` | Optional | `NotificationRecord[]` |
| `trackingLogs` | Optional | `TrackingPointRecord[]` |
| `schedules` | Optional | `TransportScheduleRecord[]` |
| `transportSettings` | Optional | `TransportSettingsConfig` |
| `attendance` | Optional | `TransportAttendanceRecord[]` |

#### UserRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `fullName` | Required | `string` |
| `email` | Required | `string` |
| `passwordHash` | Required | `string` |
| `role` | Required | `Role` |
| `schoolId` | Required | `string` |
| `externalProfile` | Optional | `import("../external-transport").ExternalTransportProfile` |
| `phone` | Optional | `string &#124; null` |
| `vehicleId` | Optional | `string &#124; null` |
| `active` | Required | `boolean` |
| `createdAt` | Required | `string` |
| `updatedAt` | Required | `string` |

#### RoutingRequirements

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `arriveMinutesBefore` | Required | `number` |
| `earliestPickup` | Required | `string` |
| `maxRideMinutes` | Required | `number` |
| `seatFillPercent` | Required | `number` |
| `maxWalkMetres` | Required | `number` |
| `stopGapMinutes` | Required | `number` |
| `lastStopToSchoolMinutes` | Required | `number` |
| `keepSiblingsSameStop` | Required | `boolean` |
| `requireLadyAttendant` | Required | `boolean` |
| `roadsToAvoid` | Required | `string` |
| `notes` | Required | `string` |

#### AlertThresholds

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `overspeedKmh` | Required | `number` |
| `stopMinutes` | Required | `number` |
| `offlineMinutes` | Required | `number` |
| `latePickupMin` | Required | `number` |
| `lateDropMin` | Required | `number` |
| `expiryDays` | Required | `number[]` |

#### SchoolConfig

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `name` | Required | `string` |
| `area` | Required | `string` |
| `address` | Required | `string` |
| `contactName` | Required | `string` |
| `contactPhone` | Required | `string` |
| `startTime` | Required | `string` |
| `endTime` | Required | `string` |
| `routingReq` | Required | `RoutingRequirements` |
| `thresholds` | Required | `AlertThresholds` |

#### VehicleRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `schoolId` | Required | `string` |
| `busNumber` | Optional | `string` |
| `regNo` | Required | `string` |
| `type` | Required | `"Bus" &#124; "Tempo Traveller" &#124; "Van"` |
| `ownership` | Required | `"Owned" &#124; "Hire"` |
| `seatsPermitted` | Required | `number` |
| `driverId` | Required | `string &#124; null` |
| `attendant` | Required | `string` |
| `attendantPhone` | Required | `string` |
| `gpsDeviceId` | Required | `string` |
| `rfidReaderId` | Required | `string` |
| `odo` | Required | `number` |
| `serviceKm` | Required | `number` |
| `lastServiceKm` | Required | `number` |
| `lastServiceDate` | Required | `string` |
| `nextServiceDate` | Optional | `string` |
| `fcExpiry` | Required | `string` |
| `permitExpiry` | Required | `string` |
| `insuranceExpiry` | Required | `string` |
| `pucExpiry` | Required | `string` |
| `taxExpiry` | Required | `string` |
| `extinguisherExpiry` | Required | `string` |
| `firstAidExpiry` | Required | `string` |
| `speedGovDue` | Required | `string` |
| `gpsCertExpiry` | Required | `string` |
| `cctvWorking` | Required | `boolean` |
| `gpsOk` | Required | `boolean` |
| `inWorkshop` | Required | `boolean` |
| `status` | Optional | `VehicleOperationalStatus` |
| `active` | Optional | `boolean` |
| `routeId` | Optional | `string &#124; null` |

#### DriverRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `documents` | Optional | `DriverDocument[]` |
| `id` | Required | `string` |
| `employeeId` | Optional | `string` |
| `schoolId` | Required | `string` |
| `name` | Required | `string` |
| `email` | Optional | `string` |
| `phone` | Required | `string` |
| `address` | Optional | `string` |
| `experience` | Optional | `string` |
| `licenceNo` | Required | `string` |
| `licenceExpiry` | Required | `string` |
| `badgeNo` | Required | `string` |
| `badgeExpiry` | Required | `string` |
| `policeVerified` | Required | `"Done" &#124; "Pending"` |
| `policeExpiry` | Required | `string` |
| `medicalExpiry` | Required | `string` |
| `vehicleId` | Optional | `string &#124; null` |
| `routeId` | Optional | `string &#124; null` |
| `userId` | Optional | `string &#124; null` |
| `availabilityStatus` | Optional | `DriverAvailabilityStatus` |
| `active` | Optional | `boolean` |

#### StopRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `name` | Required | `string` |
| `time` | Required | `string` |
| `pmTime` | Required | `string` |
| `lat` | Required | `number` |
| `lng` | Required | `number` |

#### RouteRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `pickupPoints` | Optional | `{ id: string; name: string; position: number }[]` |
| `id` | Required | `string` |
| `schoolId` | Required | `string` |
| `routeNo` | Required | `number` |
| `routeCode` | Optional | `string` |
| `name` | Required | `string` |
| `startLocation` | Optional | `string` |
| `endLocation` | Optional | `string` |
| `estimatedDistanceKm` | Optional | `number` |
| `estimatedDurationMin` | Optional | `number` |
| `vehicleId` | Required | `string &#124; null` |
| `driverId` | Optional | `string &#124; null` |
| `additionalPassengers` | Required | `number` |
| `stops` | Required | `StopRecord[]` |
| `active` | Optional | `boolean` |

#### StudentRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `studentCode` | Optional | `string` |
| `schoolId` | Required | `string` |
| `name` | Required | `string` |
| `cls` | Required | `string` |
| `section` | Optional | `string` |
| `routeId` | Required | `string &#124; null` |
| `stop` | Required | `string` |
| `pickupLocation` | Optional | `string` |
| `dropStop` | Optional | `string` |
| `address` | Required | `string` |
| `parentName` | Required | `string` |
| `parentPhone` | Required | `string` |
| `email` | Optional | `string` |
| `admissionDate` | Optional | `string` |
| `gender` | Optional | `string` |
| `parentUserId` | Optional | `string &#124; null` |
| `rfid` | Required | `string` |
| `rfidStatus` | Required | `"Active" &#124; "Lost" &#124; "Blocked"` |
| `lat` | Required | `number &#124; null` |
| `lng` | Required | `number &#124; null` |
| `locSource` | Optional | `string` |
| `consentRecorded` | Required | `boolean` |
| `consentAt` | Optional | `string` |
| `active` | Required | `boolean` |

#### PreTripCheckRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `date` | Required | `string` |
| `vehicleId` | Required | `string` |
| `shift` | Required | `"AM" &#124; "PM"` |
| `items` | Required | `Record<string, "ok" &#124; "fail">` |
| `note` | Required | `string` |
| `by` | Required | `string` |
| `at` | Required | `string` |

#### TripStudentLog

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `status` | Required | `"boarded" &#124; "atschool" &#124; "dropped" &#124; "absent" &#124; "returned"` |
| `boardAt` | Optional | `string` |
| `boardStop` | Optional | `string` |
| `dropAt` | Optional | `string` |
| `dropStop` | Optional | `string` |
| `at` | Optional | `string` |
| `otp` | Optional | `string` |
| `otpOk` | Optional | `boolean` |
| `rfid` | Optional | `boolean` |
| `rfidOut` | Optional | `boolean` |

#### TripRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `date` | Required | `string` |
| `routeId` | Required | `string` |
| `shift` | Required | `"AM" &#124; "PM" &#124; "Special"` |
| `vehicleId` | Required | `string` |
| `driverId` | Required | `string &#124; null` |
| `status` | Optional | `TripStatus` |
| `scheduledStartTime` | Optional | `string &#124; null` |
| `expectedArrivalTime` | Optional | `string &#124; null` |
| `actualArrivalTime` | Optional | `string &#124; null` |
| `notes` | Optional | `string` |
| `startedAt` | Required | `string &#124; null` |
| `endedAt` | Required | `string &#124; null` |
| `sos` | Optional | `{ at: string; by: string; resolvedAt?: string; resolvedBy?: string } &#124; null` |
| `log` | Required | `Record<string, TripStudentLog>` |

#### LeaveRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `studentId` | Required | `string` |
| `fromDate` | Required | `string` |
| `toDate` | Required | `string` |
| `trips` | Required | `"AM" &#124; "PM" &#124; "both"` |
| `kind` | Required | `"absent" &#124; "parent_pickup" &#124; "parent_drop"` |
| `reason` | Required | `string` |
| `createdBy` | Required | `string` |
| `createdAt` | Required | `string` |
| `cancelled` | Optional | `boolean` |

#### CalendarEventRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `schoolId` | Required | `string` |
| `date` | Required | `string` |
| `type` | Required | `"Holiday" &#124; "Early dismissal" &#124; "Late start" &#124; "Exam" &#124; "Event"` |
| `title` | Required | `string` |
| `time` | Optional | `string` |
| `noTransport` | Required | `boolean` |
| `notify` | Required | `boolean` |

#### NoticeRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `schoolId` | Required | `string` |
| `date` | Required | `string` |
| `at` | Required | `string` |
| `audience` | Required | `"all" &#124; "route" &#124; "bus"` |
| `routeId` | Optional | `string` |
| `vehicleId` | Optional | `string` |
| `text` | Required | `string` |
| `by` | Required | `string` |
| `channel` | Required | `"Push + WhatsApp" &#124; "Push" &#124; "WhatsApp"` |

#### ComplaintNote

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `at` | Required | `string` |
| `by` | Required | `string` |
| `text` | Required | `string` |

#### ComplaintRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `schoolId` | Required | `string` |
| `at` | Required | `string` |
| `role` | Required | `string` |
| `raisedByUserId` | Optional | `string` |
| `raisedByName` | Required | `string` |
| `raisedByPhone` | Required | `string` |
| `about` | Required | `"Bus" &#124; "Driver" &#124; "Attendant" &#124; "Timing" &#124; "Other"` |
| `category` | Required | `string` |
| `description` | Required | `string` |
| `vehicleId` | Required | `string &#124; null` |
| `driverId` | Required | `string &#124; null` |
| `routeId` | Required | `string &#124; null` |
| `studentId` | Required | `string &#124; null` |
| `severity` | Required | `"High" &#124; "Normal"` |
| `status` | Required | `"Open" &#124; "In progress" &#124; "Resolved"` |
| `assignee` | Optional | `string` |
| `resolvedAt` | Optional | `string` |
| `notes` | Required | `ComplaintNote[]` |

#### FuelLogRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `vehicleId` | Required | `string` |
| `date` | Required | `string` |
| `litres` | Required | `number` |
| `amount` | Required | `number` |
| `odo` | Required | `number` |
| `note` | Required | `string` |
| `paidBy` | Required | `string` |
| `by` | Required | `string` |
| `reviewed` | Optional | `boolean` |

#### MaintenanceJobRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `vehicleId` | Required | `string` |
| `type` | Required | `string` |
| `desc` | Required | `string` |
| `garage` | Optional | `string` |
| `estimate` | Optional | `number` |
| `cost` | Optional | `number` |
| `odo` | Optional | `number` |
| `status` | Required | `"Reported" &#124; "In workshop" &#124; "Closed"` |
| `openedOn` | Required | `string` |
| `inOn` | Optional | `string` |
| `closedOn` | Optional | `string` |
| `by` | Required | `string` |

#### RfidTapRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `eventId` | Required | `string` |
| `at` | Required | `string` |
| `uid` | Required | `string` |
| `vehicleId` | Required | `string` |
| `routeId` | Required | `string &#124; null` |
| `studentId` | Required | `string &#124; null` |
| `studentName` | Required | `string` |
| `shift` | Required | `"AM" &#124; "PM"` |
| `dir` | Required | `"in" &#124; "out" &#124; "unknown"` |
| `flag` | Required | `"unknown-card" &#124; "lost-card" &#124; "wrong-bus" &#124; "duplicate" &#124; null` |
| `lat` | Required | `number` |
| `lng` | Required | `number` |

#### TelemetryRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `vehicleId` | Required | `string` |
| `at` | Required | `string` |
| `lat` | Required | `number` |
| `lng` | Required | `number` |
| `speed` | Required | `number` |
| `ignition` | Required | `boolean` |
| `gsm` | Required | `number` |
| `battery` | Required | `number` |
| `odo` | Required | `number` |
| `panic` | Required | `boolean` |
| `source` | Required | `"device" &#124; "phone"` |

#### SubstituteRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `date` | Required | `string` |
| `routeId` | Required | `string` |
| `originalVehicleId` | Required | `string &#124; null` |
| `substituteVehicleId` | Required | `string &#124; null` |
| `originalDriverId` | Required | `string &#124; null` |
| `substituteDriverId` | Required | `string &#124; null` |
| `attendant` | Required | `string` |
| `reason` | Required | `string` |
| `scope` | Required | `"today" &#124; "perm"` |
| `createdAt` | Required | `string` |

#### DailyReportRow

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `routeId` | Required | `string` |
| `routeNo` | Required | `number` |
| `routeName` | Required | `string` |
| `driverName` | Required | `string` |
| `attendant` | Required | `string` |
| `isHired` | Required | `boolean` |
| `kmReading` | Required | `number` |
| `arrivalTime` | Required | `string` |
| `totalStudents` | Required | `number` |
| `presentStudents` | Required | `number` |
| `absentStudents` | Required | `number` |
| `totalAdditionalPassengers` | Required | `number` |
| `presentAdditionalPassengers` | Required | `number` |
| `remarks` | Required | `string` |

#### DailyReportRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `date` | Required | `string` |
| `schoolId` | Required | `string` |
| `rows` | Required | `DailyReportRow[]` |
| `operatorRows` | Required | `{ role: string; name: string; status: string }[]` |
| `savedAt` | Required | `string` |
| `by` | Required | `string` |

#### AlertIncidentNote

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `at` | Required | `string` |
| `by` | Required | `string` |
| `text` | Required | `string` |

#### AlertRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `kind` | Required | `string` |
| `severity` | Required | `number` |
| `message` | Required | `string` |
| `vehicleId` | Optional | `string` |
| `routeId` | Optional | `string` |
| `status` | Optional | `"Open" &#124; "Acknowledged" &#124; "Resolved"` |
| `notes` | Optional | `AlertIncidentNote[]` |
| `created_at` | Required | `string` |
| `acked_at` | Required | `string &#124; null` |
| `resolvedAt` | Optional | `string &#124; null` |
| `resolvedBy` | Optional | `string &#124; null` |

#### TrackingPointRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `vehicleId` | Required | `string` |
| `driverId` | Optional | `string &#124; null` |
| `tripId` | Optional | `string &#124; null` |
| `lat` | Required | `number` |
| `lng` | Required | `number` |
| `speed` | Required | `number` |
| `heading` | Required | `number` |
| `timestamp` | Required | `string` |
| `source` | Required | `"gps_device" &#124; "driver_app" &#124; "manual"` |

#### TransportScheduleRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `routeId` | Required | `string` |
| `vehicleId` | Required | `string &#124; null` |
| `driverId` | Required | `string &#124; null` |
| `tripType` | Required | `"AM" &#124; "PM" &#124; "Special"` |
| `departureTime` | Required | `string` |
| `expectedArrival` | Required | `string` |
| `daysOfOperation` | Required | `string[]` |
| `active` | Required | `boolean` |
| `notes` | Optional | `string` |
| `createdAt` | Required | `string` |

#### TransportSettingsConfig

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `departmentName` | Required | `string` |
| `contactName` | Required | `string` |
| `contactPhone` | Required | `string` |
| `operatingStart` | Required | `string` |
| `operatingEnd` | Required | `string` |
| `notifyDelays` | Required | `boolean` |
| `notifyGpsOffline` | Required | `boolean` |
| `notifyMaintenance` | Required | `boolean` |
| `notifyRouteChanges` | Required | `boolean` |
| `notifyEmergency` | Required | `boolean` |
| `defaultPreTripRequired` | Required | `boolean` |
| `defaultMaxSpeedKmh` | Required | `number` |
| `gpsStaleMinutes` | Required | `number` |

#### TransportAttendanceRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `date` | Required | `string` |
| `personType` | Required | `"student" &#124; "driver"` |
| `personId` | Required | `string` |
| `personName` | Required | `string` |
| `departmentOrClass` | Required | `string` |
| `status` | Required | `TransportAttendanceStatus` |
| `remarks` | Optional | `string` |
| `recordedBy` | Required | `string` |
| `updatedAt` | Required | `string` |

#### ActivityRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `type` | Required | `&#124; "user_registered" &#124; "user_updated" &#124; "student_added" &#124; "student_updated" &#124; "driver_added" &#124; "driver_updated" &#124; "vehicle_added" &#124; "vehicle_updated" &#124; "route_created" &#124; "route_updated" &#124; "parent_added" &#124; "trip_updated" &#124; "schedule_updated" &#124; "tracking_updated" &#124; "alert_updated" &#124; "settings_updated" &#124; "system"` |
| `title` | Required | `string` |
| `description` | Required | `string` |
| `actor` | Required | `string` |
| `createdAt` | Required | `string` |

#### NotificationRecord

Source [lib/db/types.ts](lib/db/types.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `category` | Required | `&#124; "registration" &#124; "driver" &#124; "vehicle" &#124; "alert" &#124; "route" &#124; "trip" &#124; "delay" &#124; "gps" &#124; "maintenance" &#124; "system"` |
| `title` | Required | `string` |
| `message` | Required | `string` |
| `read` | Required | `boolean` |
| `createdAt` | Required | `string` |

#### PdRow

Source [lib/report.ts](lib/report.ts).

| Field | Presence | Type |
|---|---|---|
| `trip_date` | Required | `string` |
| `shift` | Required | `"AM" &#124; "PM"` |
| `trip_id` | Required | `string` |
| `trip_status` | Required | `string` |
| `started_at` | Required | `string &#124; null` |
| `ended_at` | Required | `string &#124; null` |
| `route_id` | Required | `string` |
| `route_no` | Required | `number` |
| `route_name` | Required | `string` |
| `reg_no` | Required | `string` |
| `student_id` | Required | `string` |
| `student_name` | Required | `string` |
| `class` | Required | `string &#124; null` |
| `section` | Required | `string &#124; null` |
| `stop_name` | Required | `string &#124; null` |
| `stop_seq` | Required | `number &#124; null` |
| `planned_time` | Required | `string &#124; null` |
| `board_at` | Required | `string &#124; null` |
| `board_source` | Required | `string &#124; null` |
| `drop_at` | Required | `string &#124; null` |
| `drop_source` | Required | `string &#124; null` |
| `absent` | Required | `boolean &#124; null` |
| `returned` | Required | `boolean &#124; null` |
| `otp_ok` | Required | `boolean &#124; null` |
| `leave_kind` | Required | `string &#124; null` |
| `ride_min` | Required | `number &#124; null` |
| `late_min` | Required | `number &#124; null` |
| `status` | Required | `string` |

#### DriverDocument

Source [lib/driver-documents.ts](lib/driver-documents.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `kind` | Required | `DriverDocumentKind` |
| `name` | Required | `string` |
| `mimeType` | Required | `string` |
| `size` | Required | `number` |
| `uploadedAt` | Required | `string` |

#### ExternalDocument

Source [lib/external-transport.ts](lib/external-transport.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `kind` | Required | `ExternalDocumentKind` |
| `name` | Required | `string` |
| `mimeType` | Required | `string` |
| `size` | Required | `number` |
| `uploadedAt` | Required | `string` |

#### ExternalTransportProfile

Source [lib/external-transport.ts](lib/external-transport.ts).

| Field | Presence | Type |
|---|---|---|
| `qualification` | Required | `string` |
| `address` | Required | `string` |
| `dateOfBirth` | Required | `string` |
| `gender` | Required | `string` |
| `company` | Required | `string` |
| `designation` | Required | `string` |
| `experience` | Required | `string` |
| `emergencyName` | Required | `string` |
| `emergencyPhone` | Required | `string` |
| `idType` | Required | `string` |
| `idNumber` | Required | `string` |
| `documents` | Required | `ExternalDocument[]` |

#### RepairComplaint

Source [lib/transport/repair-complaints.ts](lib/transport/repair-complaints.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `driverName` | Required | `string` |
| `vehicle` | Required | `string` |
| `description` | Required | `string` |
| `status` | Required | `RepairStatus` |
| `createdAt` | Required | `string` |
| `updates` | Required | `{ status: RepairStatus; note: string; updatedAt: string; updatedBy: string; }[]` |

#### RepairComplaintRecord

Source [lib/transport/repair-complaints.ts](lib/transport/repair-complaints.ts).

| Field | Presence | Type |
|---|---|---|
| `schoolId` | Required | `string` |
| `driverUserId` | Required | `string` |

#### RepairDetails

Source [lib/transport/vehicle-repairs.ts](lib/transport/vehicle-repairs.ts).

| Field | Presence | Type |
|---|---|---|
| `id` | Required | `string` |
| `driverName` | Required | `string` |
| `bills` | Required | `{ id: string; name: string; mimeType: string }[]` |
| `createdAt` | Required | `string` |
| `createdBy` | Required | `string` |

#### NewVehicleRepair

Source [lib/transport/vehicle-repairs.ts](lib/transport/vehicle-repairs.ts).

| Field | Presence | Type |
|---|---|---|
| `busName` | Required | `string` |
| `busNumber` | Required | `string` |
| `parts` | Required | `RepairPart[]` |
| `notes` | Required | `string` |
| `batteryNumber` | Optional | `string` |

### Source map

- [Package scripts](package.json)
- [Root layout](app/layout.tsx)
- [Middleware](middleware.ts)
- [Session authorization](lib/auth/session.ts)
- [Local store and report derivation](lib/db/index.ts)
- [Storage types and status values](lib/db/types.ts)
- [Supabase and local query adapter](lib/supabase/server.ts)
- [School operations navigation](lib/nav.ts)
- [Supervisor navigation](lib/transport/supervisor-navigation.ts)
- [Transport workspace access](lib/transport/workspace-access.ts)
- [Environment template](.env.example)
