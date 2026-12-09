# Gather Playwright QA

Gather uses React/Vite, Express and PostgreSQL. Start Docker Desktop for the local run. In the Gather repository, install its locked dependencies and Playwright's Chromium.

```powershell
npm ci
npx playwright install chromium
docker compose up --build -d
npm run test:e2e
npx playwright show-report
```

The configuration defaults to `http://localhost:3000`, runs one Chromium worker, saves screenshots and traces for failures, and writes an HTML report to `playwright-report`. Set `GATHER_BASE_URL` to test a different deployment. For example:

```powershell
$env:GATHER_BASE_URL = 'https://gather-events-u8ib.onrender.com'
npm run test:e2e
Remove-Item Env:GATHER_BASE_URL
```

Tests create labeled Gather E2E QA organizer accounts and events. Use a disposable local or staging database for repeat runs. Uploaded files are inert fixtures and attendee email addresses use the reserved example.test domain. Accounts and booked registrations may remain after testing. The browser scenario unpublishes its event after the successful checks.

The administrator scenario requires a dedicated test admin. Before starting the local service, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in your local .env. Use the same values in `GATHER_QA_ADMIN_EMAIL` and `GATHER_QA_ADMIN_PASSWORD` for the test process. The test skips if either test variable is absent. Keep actual admin credentials out of shared artifacts. Playwright traces can contain request data.

| Scenario | Coverage |
| --- | --- |
| Account lifecycle | Signup, invalid credentials, login, sign-out and dashboard navigation |
| Build and register | Landing template, mobile preview, publish, 390 px visitor viewport, mandatory custom field, confirmation, verified QR download, participant details, CSV and chart |
| Access and capacity | Draft visibility, cross-organization access, protected admin, invalid request, duplicate registration, concurrent last seat and sold out |
| Admin and attachments | Mandatory PDF fixture, authenticated download, public reporting and admin takedown |
| Event lifecycle | Impossible event end time, future registration window, manual close, reopen, cancel and delete |

The existing `npm test` suite covers the SMTP worker and hosted-storage adapter with test providers. Actual inbox delivery through the deployed Brevo account and browser engines beyond Chromium require separate verification.
