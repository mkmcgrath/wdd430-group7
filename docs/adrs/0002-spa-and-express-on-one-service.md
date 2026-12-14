# 0002. Vite React SPA + Express on one service

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-F-3, T-F-5
- **SRS:** §9, §10, §18.2

## Context

The app needs a React front end, a JSON API, and a long-lived WebSocket server for races. It runs
on free hosting (one free Render web service, which sleeps when idle), must be easy for another team to run locally in under 20 minutes, and auth uses an httpOnly cookie
that both the API and the socket handshake must receive. The course teaches React; nothing in the
app needs server-side rendering (it's an interactive game behind a few public pages).

## Options considered

1. **Vite React SPA served by the same Express process that hosts the API and Socket.IO:** one
   deployable, one origin (no CORS, the cookie just works), simple local setup. No SSR.
2. **Next.js:** SSR and file routing we don't need. Its serverless model doesn't hold a Socket.IO
   server, so we'd still need a separate long-running Node service for realtime.
3. **Split services (static site + API service):** two deploys and two origins. Cross-origin
   cookies need `SameSite=None` + CORS with credentials, and the WebSocket needs its own CORS
   config. More moving parts for no benefit at our scale.

## Decision

Option 1. In production, Express serves `client/dist` (with a fallback to `index.html` for client
routes), the API under `/api/v1`, and Socket.IO at `/socket.io`, all on one port. In development,
Vite runs on :5173 and proxies `/api` and `/socket.io` (with `ws: true`) to Express on :3000, so
the browser still sees one origin. `createApp()` builds the Express app without listening, so
tests drive it with supertest.

## Consequences

- One Render service, one URL, one health check, one set of env vars. No CORS anywhere.
- `SameSite=Lax` cookies work for both REST and the socket handshake, which keeps CSRF handling
  simple (ADR 0005).
- No SSR, so the first paint waits for the JS bundle. We keep it small (route-level code
  splitting, Recharts and socket.io-client loaded only where needed) and passed Lighthouse ≥ 90.
- The web server and the realtime server scale together; we can't scale one without the other.
  With in-memory rooms (ADR 0007) we run exactly one instance anyway.
