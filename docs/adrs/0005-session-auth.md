# 0005. In-house session auth with DB sessions and httpOnly cookies

- **Status:** Accepted
- **Date:** 2026-12-05
- **Task:** T-B-1
- **SRS:** §5, §13.1, §16.4 (NFR-SEC-1, -2, -3, -5)

## Context

Registered users need accounts so their races are saved and their stats page is private. The
same login must work for the REST API and for the Socket.IO connection, which tags a registered
player's seat with their user ID. We have one Express service on Render, a same-origin React SPA,
Postgres via Prisma, and about a week. Logout must take effect immediately, and the security
rules in §16.4 are graded.

## Options considered

1. **Server-side sessions in Postgres + httpOnly cookie:** an opaque random token in the cookie,
   only its hash in a `Session` table. Logout and expiry are just row deletes. Costs one indexed
   lookup per authenticated request.
2. **JWT in a cookie or `Authorization` header:** stateless, but revoking a token on logout needs
   a deny-list (which is a session table anyway). Tokens in `localStorage` are exposed to XSS.
3. **OAuth / hosted auth (Auth0, Clerk, Supabase Auth):** less code, but it adds a third-party
   account, new dependencies and env secrets. It also takes the auth work we're graded on out of
   our codebase.

## Decision

Option 1.

- **Passwords:** `bcryptjs` at cost 12. Login always runs one bcrypt comparison, against a dummy
  hash when the user doesn't exist, and answers with the same generic 401 either way.
- **Tokens:** 32 random bytes (`crypto.randomBytes`), base64url. The cookie carries the raw token.
  The `Session` row stores only its SHA-256 hex (`tokenHash`), so a database leak can't be replayed
  as a login. `createSessionResolver` (`server/src/auth/session.ts`) turns a cookie header into a
  user for both `requireAuth` (REST) and the Socket.IO handshake.
- **Cookie:** `kc_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 30 days, `Secure` in
  production (Render terminates TLS, so `trust proxy` is 1 there, per NFR-SEC-7).
- **CSRF (NFR-SEC-5):** no CSRF tokens. The SPA and API share one origin. `SameSite=Lax` keeps the
  cookie off cross-site `POST`s. Every request with a body must be `application/json` (415
  otherwise), and an HTML form can't send that cross-origin without a CORS preflight, which we
  never approve.
- **Brute force:** register and login are each limited to 10 requests/min/IP, on top of the
  300/min limit for all of `/api`.

## Consequences

- Logout and expiry are immediate and simple. Expired rows are deleted when they're seen, and
  when their user logs in again.
- Every authenticated request costs one indexed DB lookup. That's fine at our scale.
- The rate limiters are in memory, which matches our single instance (ADR 0007). With more
  instances, they'd need a shared store.
- If the client ever moves to another origin, revisit CSRF: `SameSite=Lax` and JSON-only would no
  longer be enough on their own.
