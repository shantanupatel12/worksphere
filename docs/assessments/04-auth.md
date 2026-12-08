# Assessment 04: Auth & Security

**Status:** Partial

## What Was Asked
Implement secure authentication, short-lived access tokens, refresh-token rotation with revocation, server-side RBAC, record-level tenant isolation, and auth abuse protection.

## What I Built
* `crypto.scrypt` password hashing with `timingSafeEqual` ([crypto.ts](../../apps/api/src/utils/crypto.ts)).
* Short-lived access JWTs (`900s`) + SHA-256 hashed refresh tokens with rotation, reuse family revocation, and logout revocation ([auth.service.ts](../../apps/api/src/services/auth.service.ts), [refreshToken.repository.ts](../../apps/api/src/repositories/refreshToken.repository.ts)).
* Server-side `requireAuth`, `requirePlatformAdmin`, and `requireOrgMember` middleware ([auth.ts](../../apps/api/src/middleware/auth.ts), [tenant.ts](../../apps/api/src/middleware/tenant.ts)).
* In-memory fixed-window auth rate limiting returning `429 RATE_LIMITED` + `Retry-After` on `/register`, `/login` (keyed by `ip + lowercased email`), and `/refresh` ([rateLimit.ts](../../apps/api/src/middleware/rateLimit.ts), [auth.routes.ts](../../apps/api/src/routes/auth.routes.ts)).

## How to Verify
* Run `npm --prefix apps/api test` (especially [auth.test.ts](../../apps/api/tests/auth.test.ts) and [tenant.test.ts](../../apps/api/tests/tenant.test.ts)).

## Test & CI Evidence
* 7 tests in `auth.test.ts` and 4 tests in `tenant.test.ts` verify registration/login errors, token rotation & family reuse revocation, `platform_admin` separation, `403`/`404` cross-tenant blocking, and `429` rate limits (using small test-only limiters; default `NODE_ENV=test` ceiling is high so existing tests pass).

## Honest Status & Known Gaps
* **Partial:** Rate limiting is in-memory per API instance (not shared via Redis across instances), and `/login` has no separate per-IP total cap across multiple email addresses.
