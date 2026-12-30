# ZEVORAH backend — Phase 1

This NestJS app keeps the existing Neon/PostgreSQL connection and adds admin-only
authentication. Customer accounts and customer authentication are not included.
TypeORM schema synchronization and automatic migrations are disabled.

## Structure

- `src/admin/`: admin entity, setup/login/logout/password APIs, DTO validation,
  setup-key guard, JWT/session guard, and authentication service.
- `src/database/migrations/`: the admin tables migration. It is registered but
  is **not run automatically**.
- `src/database/data-source.ts`: TypeORM CLI configuration; requires the direct
  Neon URL for manual migration commands.
- `src/email/`: reusable Resend service and HTML template renderer.
- `src/app.module.ts`: existing Neon connection plus the Phase 1 modules.

## Environment

Set these in `.env` or the deployment environment:

- `DATABASE_URL`: existing Neon app connection string.
- `DATABASE_URL_UNPOOLED`: direct Neon connection string, only for migration CLI.
- `JWT_SECRET`: at least 32 bytes of random secret material.
- `JWT_ACCESS_TOKEN_TTL_SECONDS`: optional integer, defaults to `900`.
- `ADMIN_SETUP_KEY`: secret required in the `x-admin-setup-key` header for the
  one-time setup route. It is never stored in source code or the database.
- `RESEND_API_KEY` and `RESEND_FROM_EMAIL`: required when sending email.
- `SAFEPAY_ENV`: `sandbox` or `production`.
- `SAFEPAY_API_KEY`, `SAFEPAY_SECRET_KEY`, and `SAFEPAY_WEBHOOK_SECRET`:
  backend-only Safepay credentials.
- `BACKEND_PUBLIC_URL`: public backend origin used for Safepay return URLs.
- `FRONTEND_URL`: frontend origin (or comma-separated allowed origins).

The supplied setup key is stored only in the ignored local `.env`; use a
high-entropy key in production because a fixed numeric key has limited entropy.
Call setup only from a trusted tool/backend and never expose its key in the
frontend. Do not commit `.env`. The Resend credentials were not present in the
current environment after the previous cleanup; provide them again before
sending mail.

## Database migration

`src/database/migrations/1800000000000-CreateAdminAuthTables.ts` creates:

- `admins`: UUID, email, password hash, created and updated timestamps. A
  database index enforces one admin account and unique case-insensitive email.
- `admin_sessions`: one row per access token, used for logout and revocation.
- `admin_setup_state`: a durable setup-complete marker so public setup stays
  disabled even if the admin row is later removed manually.

The migration has **not** been executed. Apply it only after confirming the
target Neon branch and setting `DATABASE_URL_UNPOOLED`:

```bash
npm run migration:show
npm run migration:run
```

The app uses `synchronize: false` and `migrationsRun: false`; starting it does not
alter the database. Admin API calls that need these tables will fail until the
migration is applied.

## Storefront setup

The storefront checkout stays disabled until a shipping policy is saved. After
the database migrations are applied, sign in at `/admin`, open **Content**, and
include a policy such as this in the settings JSON:

```json
{
  "shipping": {
    "fee": 300,
    "freeShippingThreshold": 5000
  }
}
```

Set `freeShippingThreshold` to `null` to always charge the configured fee.
Checkout recalculates shipping and discounts on the backend; the values shown
in the browser are informational until the order is created.

## Safepay hosted checkout

The storefront offers Cash on Delivery and Safepay hosted checkout. Safepay
shows the payment instruments enabled for the merchant account; card or payment
credentials are entered only on Safepay. The backend calculates the order
amount, creates the payment session, and returns a hosted checkout URL.

Set the Safepay credentials and URLs above in the backend environment only.
`BACKEND_PUBLIC_URL` must be reachable by Safepay for redirect and webhook
delivery; use a public HTTPS URL outside local sandbox development. Register
`https://<backend-origin>/api/payments/safepay/webhook` in the Safepay merchant
dashboard. Never add Safepay credentials to frontend environment variables.

Before deploying this feature, verify the target database branch and apply the
new migration manually:

```bash
npm run migration:show
npm run migration:run
```

The Safepay return endpoint verifies the provider's signed redirect but never
marks an order paid. Only a valid HMAC-SHA512 webhook whose tracker, order
reference, currency, and amount match the order can change its payment status
to `PAID`. Duplicate webhook events are ignored. Test the complete flow with
Safepay sandbox credentials and test payment instruments before enabling
production mode.

## Admin APIs

- `POST /api/admin/setup`: initial admin only. JSON body: `email`, `password`;
  requires `x-admin-setup-key`. It cannot create a second admin.
- `POST /api/admin/login`: JSON body: `email`, `password`. Returns a short-lived
  Bearer access token and safe admin fields only.
- `POST /api/admin/logout`: requires `Authorization: Bearer <token>`; revokes
  that token's session.
- `PATCH /api/admin/change-password`: requires Bearer token and JSON body
  `currentPassword`, `newPassword`. It revokes all admin sessions, requiring a
  fresh login.

Passwords must be 12–72 UTF-8 bytes and are hashed with bcrypt. JWTs use HS256,
an expiration, and a database-backed session ID. Login and setup are rate
limited; request validation rejects unknown fields and malformed email values.
There is no public admin registration endpoint.
The built-in rate limiter is in-memory and per instance; multi-instance
deployments need a shared throttling store or an edge rate limit.

## Email

Import `EmailModule` and inject `EmailService` to send future messages:

```ts
await emailService.sendBrandedEmail('person@example.com', {
  title: 'Your message',
  preheader: 'A short preview',
  paragraphs: ['Plain text paragraphs are safely escaped into the template.'],
});
```

`sendEmail` is also available for trusted custom HTML. Resend API errors are
logged without recipient or credential data and are returned as service errors.

## Run and test

```bash
npm install
npm run build
npm test
npm run start:dev
```

`postman/ZEVORAH-Admin-Phase-1.postman_collection.json` contains requests for
setup, second-setup rejection, login validation, password change, and logout.
Set the collection variables before use. Run it against a disposable database
after applying the migration; the migration must remain unapplied until you
explicitly choose to run it.
