<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## User registration and login

Configure `DATABASE_URL`, `JWT_SECRET`, `RESEND_API_KEY`,
`RESEND_FROM_EMAIL`, and `FRONTEND_URL`. The Resend sender address must be
verified in your Resend account. `JWT_SECRET` must be at least 32 bytes;
generate one with `openssl rand -hex 32`. `FRONTEND_URL` is the frontend URL
used for email verification links. Set `CORS_ORIGINS` to a
comma-separated list of exact frontend origins allowed to make credentialed
requests; if omitted, it defaults to `FRONTEND_URL`. Set `NODE_ENV=production`
for Secure cookies.
For a frontend on a different site (not merely another subdomain), set
`AUTH_COOKIE_SAME_SITE=none`; this requires HTTPS. The default is `lax`.

### Authentication endpoints

- `POST /auth/register`: `{ "firstName", "lastName", "email", "password",
"confirmPassword" }`; passwords must be 12–72 UTF-8 bytes because bcrypt has a
  72-byte input limit. The password is
  bcrypt-hashed, the role is always `CUSTOMER`, and welcome and verification
  messages are sent. Mail failure does not roll back registration; see
  `emailSent` in the response.
- `POST /auth/verify-email`: `{ "token" }` from the verification email.
- `POST /auth/resend-verification`: `{ "email" }`; returns a generic response.
- `POST /auth/login`: `{ "email", "password" }`. Verified active accounts
  receive a 15-minute access JWT and a 7-day refresh JWT in HttpOnly cookies.
- `POST /auth/refresh`: rotates the refresh JWT and its database session.
- `POST /auth/logout`: revokes the refresh session and clears auth/CSRF cookies.
- `GET /auth/me`: current authenticated user's safe profile.
- `GET /auth/csrf`: returns a CSRF token for clients that reloaded the page.
- `POST /auth/forgot-password`: `{ "email" }`; always returns a generic message.
- `POST /auth/verify-reset-otp`: `{ "email", "otp" }`; returns a one-time
  `resetToken` only after a valid, unexpired OTP.
- `POST /auth/reset-password`: `{ "email", "resetToken", "newPassword",
"confirmPassword" }`.
- `POST /auth/change-password`: `{ "currentPassword", "newPassword",
"confirmNewPassword" }`; requires authentication and CSRF protection.

The browser must send requests with `credentials: 'include'`. For cookie-based
mutations, first call `GET /auth/csrf`, then send its cookie and token in the
`X-CSRF-Token` header. This is required for login as well. After login or token
refresh, use the newly returned CSRF token for subsequent mutations. Access and
refresh tokens are never returned in JSON. Auth and OTP endpoints are
rate-limited; the default throttler uses in-memory counters, so multi-instance
deployments need shared rate-limit storage.

### Profiles and admin users

- `GET /users/profile`, `PATCH /users/profile` (first/last name only), and
  `PATCH /users/change-email` (verification link sent to the new address).
- Admin-only `GET /users` supports `page`, `limit`, `search`, `role`,
  `accountStatus`, and `sortOrder=ASC|DESC`; it includes aggregate user counts.
- Admin-only `GET /users/:id`, `PATCH /users/:id/status`, and
  `DELETE /users/:id` with `{ "confirm": true }`.

Users can only modify their own profile. User removal is a soft deactivation;
related order/payment history is not cascaded. The last active admin cannot be
deactivated or removed, and an admin cannot remove their own account. Roles
cannot be changed through customer-facing APIs. Provision the initial admin
through a trusted database operation.

The additive migration is at
`src/database/migrations/1798390000000-AddAuthSecurity.ts` and has **not** been
applied. After reviewing it against a Neon development branch, run migrations
using the direct/unpooled `DATABASE_URL_UNPOOLED`, not the pooled app URL.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
