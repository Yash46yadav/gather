# Gather

Gather is a free event registration platform. Organizers build an event landing page and registration form, set ticket availability, publish a public URL, and manage the participant list from their workspace.

## Quick start

Start Docker Desktop, then run this from the repository root.

```powershell
docker compose up --build
```

| Open | Address |
| --- | --- |
| Organizer workspace | http://localhost:3000 |
| Reviewer email inbox | http://localhost:8025 |

| Demo account | Value |
| --- | --- |
| Email | `demo@gather.test` |
| Password | `GatherDemo2026!` |

The first startup runs the migration and seeds Northstar Studio with a draft event, a published event, a past event, and sample participants. The published summit has general seats available and a sold-out student category. A visitor can register for a general ticket with any unused test email address, then see the confirmation in Mailpit.

Use **Ctrl+C** to stop the foreground session or `docker compose down` to stop it from another terminal. Database records and uploads persist in named volumes.

### Develop locally

Install Node.js 24 and Docker Desktop. Use these commands from the repository root.

```powershell
docker compose up -d db mail
Copy-Item .env.example .env
npm ci
npm run build
npm start
```

In a second terminal, run `npm run dev` for Vite on http://localhost:5173. It proxies API and media requests to the backend on port 3000. Run `npm run seed` to explicitly apply migrations and create the demo account. Seeding is idempotent.

### Verification

```powershell
npm run build
npm test
```

The integration suite uses a disposable embedded PostgreSQL cluster and a socket-backed test SMTP server. For an environment where embedded PostgreSQL cannot run, set `TEST_DATABASE_URL` to an empty disposable PostgreSQL database whose name ends in `_test` before running the tests. PostgreSQL tests cover organization isolation, public visibility, capacity races, duplicate registrations, registration windows, validation, retained answer labels, CSV safety, SMTP delivery, platform admin access, event moderation, private registration attachment downloads, QR ticket generation, and registration trends.

## Reviewer walkthrough

1. Create an organization account or sign in with the demo account.
2. Choose **New event** and enter event details. Add a schedule or speakers section and preview the page at desktop and mobile widths.
3. Add a required dropdown to the registration form. Create two ticket categories and set the registration window.
4. Save a draft, publish the event from its management page, and copy the public URL.
5. Open the link in a private window. Choose a ticket, submit the form, and note the registration ID.
6. Check Mailpit for the confirmation. Return to the organizer view, search for the participant, inspect the answers, and export the filtered CSV.

## Architecture

| Layer | Responsibility |
| --- | --- |
| `web/` | React dashboard, four-step builder, reusable event renderer, public registration, participant management, and responsive motion styles. |
| `shared/` | Zod validation for organization and event data, dynamic field definitions, and public answers. |
| `server/modules/` | Express routes for sessions, event management, public registration, participant search, and CSV export. |
| `server/db.js` and `server/migrations/` | Parameterized SQL, schema migration, and transaction management. |
| `server/mail.js` | SMTP delivery with persistent retry state in PostgreSQL. |

```mermaid
flowchart TD
    O[Organizer workspace] --> E[Event and participant API]
    V[Public event page] --> R[Public registration API]
    E --> D[(PostgreSQL)]
    R --> T{Event row locked}
    T -->|Available and valid| D
    T -->|Closed or invalid| F[Form feedback]
    D --> M[Email outbox worker]
    M --> S[SMTP inbox]
```

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ SESSIONS : owns
    ORGANIZATIONS ||--o{ EVENTS : owns
    EVENTS ||--|{ TICKETS : offers
    EVENTS ||--o{ REGISTRATIONS : collects
    TICKETS ||--o{ REGISTRATIONS : selected_for
    REGISTRATIONS ||--o| EMAIL_OUTBOX : schedules
```

The event record stores editable page sections and form definitions as JSONB. A registration stores the submitted values alongside the field IDs, labels, and types used when the visitor submitted. The event/email pair is unique, and a composite foreign key ensures the chosen ticket belongs to the same event.

## API reference

All routes begin with `/api`. Write requests include `X-Gather-Request: 1`. Organizer routes use the session cookie issued by login or signup. Errors return `{ "message": "...", "details": { ... } }` when validation details are available.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Check API and database connectivity. |
| `POST /auth/signup`, `POST /auth/login` | Create an account or establish a session. |
| `GET /auth/me`, `POST /auth/logout` | Read the organizer profile or revoke the session. |
| `GET /events`, `POST /events` | Read the workspace summary or create an event. |
| `GET /events/:id`, `PUT /events/:id`, `DELETE /events/:id` | Read, update, or delete an owned event. |
| `PATCH /events/:id/status` | Accepts `{ "action": "publish" }` or `unpublish`, `close`, `reopen`, `cancel`. |
| `GET /events/:id/participants` | List participant details. Query with `q`, `ticket`, `from`, `to`, and `page`. Add `format=csv` for a filtered export. |
| `POST /auth/admin/login` | Establish a session for a configured platform administrator. |
| `GET /admin` and `PATCH /admin/…` | Review organizations, events, and reports. Suspend organizations, take down or restore events, and dismiss reports. |
| `POST /public/events/:slug/report` | Submit a reason for platform review. |
| `GET /public/events/:slug/tickets/:id` | Verify a ticket without exposing attendee information. Add `/download` for the QR ticket PDF. |
| `GET /events/:id/participants/:registrationId/files/:fieldId` | Download a submitted file using an organizer session. |
| `GET /public/events/:slug` | Fetch public event content and seat availability. |
| `POST /public/events/:slug/register` | Accepts `email`, `ticketId`, and an `answers` object keyed by field UUID. Returns a registration ID. Send multipart with JSON in `payload` and each file keyed by its field UUID when attaching files. |
| `POST /media` | Upload a multipart `image` up to 3 MB. Signup logos use `?purpose=signup`. |

The API uses `401` for missing sessions, `404` for unavailable or foreign events, `409` for event-state conflicts or duplicate registrations, `422` for validation errors, and `429` for rate limits.

## Key engineering decisions & trade-offs

- **React, Vite, and Express** keep the frontend build and API independently readable. JavaScript and shared Zod schemas keep the browser and server validation contracts in one place. The frontend uses custom CSS for the workspace design, contextual skeletons, button feedback, preview transitions, and reduced-motion behavior.
- **PostgreSQL with parameterized SQL** fits the event, ticket, and participant relationships. The registration transaction locks one event row before reading capacities, checking the registration window, and inserting a registration. Capacity edits and organizer state changes acquire the same lock. Requests for different events can proceed independently.
- **A durable confirmation outbox** is inserted alongside the registration. A retrying SMTP worker takes ready rows with `FOR UPDATE SKIP LOCKED`. If delivery fails, the saved registration is still valid. An interrupted send can occasionally be repeated if SMTP accepts the message before the database records it as sent.
- **Published changes are immediate.** The preview reflects unsaved edits and shares the public renderer. Organizers can save new drafts or edit a live event. The event slug remains stable after renaming.
- **CSV exports preserve custom answers.** Spreadsheet formula prefixes are neutralized. Participants can be searched by their designated name, email and phone fields. A short-text field ending in “name” supplies the participant name. Email is required outside the customizable fields, and each normalized email can register once per event.
- **Lifecycle assumptions.** Active events are published, have not ended, and are not manually closed. Cancelling leaves a public cancellation notice and preserves participant records. Events with registrations cannot be deleted. Form times use the organizer’s browser timezone, and date filters use UTC days.

## Scope and hosting

Core flows include organizer auth and dashboard, event creation, the landing page builder, all nine field types, tickets and capacity, publishing, confirmation email, participant details, filtering, CSV export, and event management. Bonus features include platform administration, event reporting and moderation, downloadable QR tickets, drag-and-drop section ordering, three customizable landing-page templates, a 14-day registration chart, and participant upload fields. Payments are outside the project scope.

### Test the bonus features

1. In the event editor, choose **Classic**, **Spotlight**, or **Editorial**. Add two sections and reorder their drag handles. The up and down buttons are available for keyboard and touch use.
2. Add a **file upload** field in the registration form. Each event may request up to three PDF, PNG, or JPEG files, up to 2 MB each. Files are stored with the booking inside the same transaction. The organizer can download them from participant details, and the CSV includes their filenames.
3. Register as a visitor and click **Download QR ticket**. Scan the PDF's QR code or open the verification link to check the ticket. The verification page exposes the event, ticket category, and registration ID. It never exposes participant contact information or answers.
4. Open the event management screen to see its **Registrations over time** chart. Counts are grouped by UTC date for the past 14 days.
5. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (14–128 characters) and restart. Use an email separate from your organizer account. Open `/admin/login`. Submit a report from a public event page, review it as admin, and take down or restore the event. The panel can also suspend or reactivate an organizer. Keep admin credentials private.

QR tickets become unavailable when their event is unpublished or taken down. Cancelling an event marks its tickets cancelled. QR verification confirms a registration record and does not implement single-use check-in. Participant attachments count toward PostgreSQL storage. Existing events use **Classic** until an organizer chooses another template.

For a free public demo, follow the [Render, Supabase, and Brevo deployment guide](docs/DEPLOYMENT.md). The Docker Compose setup is a reviewer environment and binds services to loopback. For a hosted instance, use HTTPS, set `SECURE_COOKIES=true`, set `TRUST_PROXY` to the number of trusted proxy hops, supply a private `DATABASE_URL` and SMTP credentials, use a persistent `MEDIA_DIR`, and disable demo seeding. The Blueprint sets HTTPS cookie behavior and supports Supabase Storage and Brevo through server-side environment variables. Do not expose Mailpit to the internet. An SMTP sender needs a verified domain with your provider. Media uploads use file signatures and size limits, and the signup upload route is rate-limited. Media URLs are public if known. The demo uses per-process rate limits and an in-memory CSV export, suited to a single instance and moderate participant lists.
