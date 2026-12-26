# Authentication

## Overview

Authentication is JWT-based with a session store in the SQLite database. Every login creates a session with a random id (`sid`). Two token types carry it:

- **Access token**: short-lived (15 min), sent in the `Authorization` header only
- **Refresh token**: long-lived (7 days), stored in an `httpOnly` cookie

Both tokens embed the `sid`. The access token is only accepted while its session is alive, so logout, password changes and eviction end it immediately. Tokens are signed and verified with HS256 only.

## Login Flow

```
Client                          Server
  │                               │
  │  POST /auth/login             │
  │  { username, password }  ───► │  1. Validate credentials (scrypt)
  │                               │  2. Generate access + refresh tokens
  │                               │  3. Create a session (sid) in the session store
  │  { accessToken }         ◄─── │  4. Set refreshToken cookie (httpOnly)
  │                               │
  │  GET /plants                  │
  │  Authorization: Bearer ...──► │  5. Verify JWT signature
  │                               │  6. Check the session is alive (401 otherwise)
  │  { data: [...] }         ◄─── │
  │                               │
  │  POST /auth/refresh-token     │
  │  (cookie: refreshToken)  ───► │  7. Verify refresh token signature
  │                               │  8. Check its session is alive (401 otherwise)
  │  { accessToken }         ◄─── │  9. Issue new access token, same session
  │                               │
  │  POST /auth/logout            │
  │  (cookie: refreshToken)  ───► │ 10. End that session only
  │                               │     Clear cookie
```

## Token Delivery

Access tokens are sent in the `Authorization` header. A token in an `accessToken` cookie is ignored.

```
Authorization: Bearer <accessToken>
```

The refresh token is always delivered via cookie:
```
Cookie: refreshToken=<refreshToken>; HttpOnly; SameSite=Strict; Path=/api/v2/auth
```

The `path` restriction scopes the cookie to the auth module: it is sent to
`/refresh-token` (to mint new access tokens) and to `/logout` (so the session
can be invalidated server-side), but never to regular API calls outside
`/auth`. Logout also clears the cookie on the paths used by earlier releases
(`/api/v2/auth/refresh-token` and `/`), so sessions created before an upgrade
can still sign out cleanly.

## Guest Access

Guest users can read all public data but cannot create, modify, or delete anything.

```
POST /auth/login/guest
  → Returns { accessToken } (1h expiry)
  → Sets refreshToken cookie (same /auth path scope as a regular login, 1h expiry)
```

All guests share one account but each guest login gets its own session, so concurrent guests do not end each other's sessions (up to `AUTH.MAX_GUEST_SESSIONS`). The `makeGuestReadOnly` hook is registered once on the API prefix and answers `403` to any non-GET, non-HEAD, non-OPTIONS request from a guest with a live session, except the session endpoints. The shared guest account cannot be edited or deleted through the profile or admin routes.

## SSE Ticket Authentication

`EventSource` does not support custom headers, so both SSE endpoints (`/sales`, `/more-info`) use one-time tickets. Guests may request tickets:

```
1. POST /auth/ticket           (requires valid JWT)
   → { ticket: "a3f9b2..." }

2. GET /sales?ticket=a3f9b2...
   → Ticket validated and burned immediately
   → SSE stream begins
```

Tickets:
- Expire after **60 seconds**
- Are **single-use** (burned on first use, even if invalid)
- Are generated with `crypto.randomBytes(32)`

A bad, used or expired ticket answers `401`. Ticket creation and the AI stream are rate limited per user (`USER_RATE_LIMIT`). SSE routes use `makeAuthenticateSSE({ loadUserFromDb })`. See the middleware reference below. Ticket TTL and the session limit live in `core/config` (`AUTH.SSE_TICKET_TTL_MS`, `AUTH.MAX_SESSIONS_PER_USER`).

## Roles

| Role | Code | Permissions |
|------|------|-------------|
| Admin | `admin` | Full access, including component CRUD |
| User | `user` | CRUD on own plants, substrates, watering records |
| Guest | `guest` | GET only |

The `isAdmin` hook checks `request.user.role === 'admin'` (case-insensitive). The guest restriction is enforced once by `makeGuestReadOnly`, before any route, so new mutating routes are covered by default.

## Session Store

Sessions are rows of the `sessions` table (`sid`, `user_id`, `expires_at`, `created_at`, times in epoch milliseconds). The store queries through Kysely, so a session written while another transaction is open survives that transaction rolling back. `has` and `end` filter on both `user_id` and `sid`, so one user cannot end or confirm another user's session.

- **Max sessions per user:** 3. When exceeded, the oldest session (by `created_at`, then rowid) is evicted. The guest account uses a larger limit (1000) and a 1 h lifetime.
- **Persistence:** sessions survive a server restart. The upgrade that introduced the table ended every earlier login once: tokens from before it carry no `sid` and answer `401`.
- **Cleanup:** expired rows are pruned on create (up to 200 per call) and swept periodically by the maintenance scheduler.
- **Invalidation:** `POST /logout` ends the session named by the refresh token, including its access token. The profile update in `AuthUseCases.ts` removes **all** sessions for the user after a password change.
- **SSE tickets** (60 s, single use) stay in process memory; a restart only invalidates tickets that are seconds old.

> A multi-instance deployment would still need a shared store for tickets; the `sessionStore` / `ticketStore` interfaces in `core/auth/sessions.ts` are the only place to change.

## Middleware Reference

The Fastify hooks live in `src/core/middleware/auth.ts`; tokens and stores live in `src/core/auth/`.

### `authenticateToken`

Validates the bearer access token and checks that its session is alive. Answers `401` otherwise. Sets `request.user` on success.

```typescript
app.get('/protected', { onRequest: authenticateToken }, handler);
```

### `optionalAuthenticateToken`

Like `authenticateToken`, but never blocks the request. `request.user` is set if a valid token is present, `undefined` otherwise. Used for `GET /plants` so public plants are visible without login.

```typescript
app.get('/', { onRequest: optionalAuthenticateToken }, handler);
```

### `isAdmin`

Requires `request.user.role === 'admin'`. Must be placed after `authenticateToken`.

```typescript
app.post('/admin', { onRequest: [authenticateToken, isAdmin] }, handler);
```

### `makeGuestReadOnly`

Global hook. Blocks unsafe methods from a live `guest` session with `403`. Registered in `buildApp` as an `onRequest` hook before the routes.

```typescript
app.addHook("onRequest", makeGuestReadOnly(apiBase));
```

### `makeAuthenticateSSE(options)`

The SSE authenticator. It validates the one-time ticket, burns it, then sets `request.user`:

- `makeAuthenticateSSE()`: no DB lookup; `request.user` carries only `{ id, username: '', role: 'user' }`. Used by sales.
  User id `0` is a valid identity.
- `makeAuthenticateSSE({ loadUserFromDb: true })`: also loads username and role from the database. Used by moreInfo.

```typescript
app.get('/', { onRequest: makeAuthenticateSSE({ loadUserFromDb: true }) }, sseHandler);
```

---

← [Database](./database.md) · **Next:** [API Reference](./api-reference.md)
