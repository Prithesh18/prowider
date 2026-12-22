# Prowider: Lead Generation and Automatic Distribution

Next.js (pages and API routes) with PostgreSQL.

**Live demo:** https://prowider-delta.vercel.app

- [Enquiry form](https://prowider-delta.vercel.app/request-service)
- [Provider dashboard](https://prowider-delta.vercel.app/dashboard)
- [Test tools](https://prowider-delta.vercel.app/test-tools) (admin password shared with the submission)

## Run locally
1. Install Node.js 20 or newer.
2. Open the project folder: cd prowider
3. Copy `.env.example` to `.env.local` and fill in the three values.
4. `npm install`
5. `npm run dev` (creates tables and seed data, then starts on http://localhost:3000)

## Deploy (Vercel + Neon)
1. Create a PostgreSQL project on Neon and copy its connection string.
2. Set Root Directory to prowider.
3. Import this repository into Vercel.
4. Add `DATABASE_URL`, `ADMIN_PASSWORD` and `WEBHOOK_SECRET` as environment variables.
5. Deploy. The build step runs `scripts/setup-db.js`, which is safe to run repeatedly.

`vercel.json` runs the functions in Singapore (`sin1`). Change it if your database is elsewhere.

## Pages
- `/request-service`: customer enquiry form
- `/dashboard`: all providers, search, service filter, pagination; refreshes every 3 seconds
- `/test-tools`: protected by the admin password

## API
| Method and path | Body / headers | Result |
|---|---|---|
| `POST /api/leads` | `name, mobile, city, serviceId, description` | 201, 400 (invalid), 409 (duplicate) |
| `GET /api/dashboard` | query: `search, service, pages` | providers with leads and quota |
| `POST /api/subscribe` | `providerId` | 201 with a PENDING payment |
| `POST /api/webhook/payment-success` | `eventId, paymentId, status` (`success` or `failed`); header `x-webhook-signature` | 200, 400, 401, 404 |
| `GET, POST /api/test-tools` | header `x-admin-password`; `action, providerId` | test operations |

The webhook path receives both results; the `status` field tells them apart.
The signature is the hex HMAC-SHA256 of the raw request body using `WEBHOOK_SECRET`.

## Database design
- `services`, `providers`, `provider_services`: master data
- `allocation_rules`: mandatory and rotation-pool providers per service
- `rotation_state`: last provider picked per service (persists across restarts)
- `leads`: unique `(mobile, service_id)`
- `lead_assignments`: unique `(lead_id, provider_id)`
- `notifications`: one per assignment, with status and attempts
- `payments`, `payment_events`: unique `event_id`, with delivery count
- `settings`: switch to simulate email failure

## Lead distribution and concurrency
- The lead is inserted and allocated in one transaction, so there are no partial allocations.
- Provider rows are locked with `SELECT ... FOR UPDATE` in ID order. Allocations therefore run one at a time, read fresh quotas and cannot deadlock each other. This favours correctness over throughput, which suits eight providers.
- Mandatory providers are chosen first. The rest come from round robin, skipping inactive or full providers.
- If three valid providers are not available, nothing is assigned and the lead is stored as `PENDING` with a reason.
- Unique constraints and a `CHECK` on remaining quota guard the rules at database level.
- Emails are sent after commit. A failure is recorded and can be retried without creating new assignments. Email is **simulated**.

## Webhook security and duplicates
- The signature is compared in constant time; unsigned calls get 401.
- The payment row is locked, then the event is inserted with `ON CONFLICT DO NOTHING`. A repeated event changes nothing.
- A payment that is no longer `PENDING` is never applied again, even with a new event ID.
- The secret never reaches the browser; test tools sign events on the server.

## Assumptions
- A quota cycle is a calendar month (Indian time). A successful payment starts a new cycle by resetting remaining quota to 10.
- Provider 1 is mandatory for Services 1 and 3, and Provider 5 for Service 2, so at most 20 leads can be allocated in one cycle. Further leads stay pending by design.
- The brief mentions submitting "without selecting any Service" but also lists a Service Type field. The field is kept because allocation depends on it.
- The dashboard is public, as the brief asks for a common testing dashboard. A real product would require provider login.

## Tests
Start the app, then run `npm test` (or set `BASE_URL`). **It deletes all leads and payments.**
