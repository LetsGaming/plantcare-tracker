# Full-spectrum audit: PlantCare Tracker

Date: 2026-12-06. Commit audited: `19b42a1` (main, after fast-forward from `62f6b68`). Mode: report only, no source or doc edits.

## Assumptions (from the interview)

| Item | Value |
|---|---|
| Authority | Report only |
| Exposure | Self-hosted behind auth or VPN. Multiple authenticated users with roles plus a guest login. A hostile authenticated user is in scope. An unauthenticated internet attacker is lower likelihood. Severities are calibrated to this. |
| Depth | Exhaustive request. Delivered as a risk-weighted read of all areas by seven parallel read-only reviewers. It is not a line-by-line read of 44k lines (see Coverage). |
| Checks | Project gates and dependency audit were run. The dev stack was not started. No runtime probing. |

## 1. Executive summary

The codebase is in good shape. Object-level authorization is sound on every plants, watering, substrate, component and image route that was traced. Auth is solid (DB-backed revocable sessions, pinned HS256, bounded scrypt, default-deny guest hook). No user-reachable SSRF exists, because all outbound hosts are hardcoded. Production dependencies have no advisories. All gates pass except one load-sensitive timeout (see section 2).

There are no Critical or High findings. The 9 Medium findings are mostly operability and hardening gaps, not exploitable holes:

1. Error causes are never logged (`{ err }` serializes as `{}`), so a failed startup or migration leaves no diagnosable cause.
2. Production configuration is not validated: weak or identical JWT secrets boot fine, and an unset `NODE_ENV` silently runs development mode (stack traces to clients, request bodies in logs).
3. A failed logout request is silently undone by auto re-login.
4. Multipart field limits and the recognition endpoint are not bounded against a hostile authenticated user.
5. There is no operator runbook (restore, rollback, secret rotation), and no snapshot before data-deleting migrations.
6. CI does not enforce the locale parity gate that the project rules list, and the workflow has no `permissions` block.

Code follows its docs for routes and the dev seed. It does not for several operator-facing statements (log destination, PM2 start command, memory limit, scraper counts, test counts).

Fix first: the logging format (BUG-002). It is one place, and it makes every later failure diagnosable. Second: production config validation (SEC-001).

Counts: Critical 0, High 0, Medium 9, Low 29, Info 6 (44 findings). Tracks: SEC 14, BUG 17, PERF 2, CC 4, DEP 1, DOC 3, FO in section 4.

## 2. Scope and method

- Areas: backend core, auth, config, migrations, Docker, CI; plants, watering, substrate, components, pagination; images, recognition, tools; sales scrapers, AI care guide, link search; frontend stores, API layer, router, static server; frontend views and components; docs and dev tooling.
- Excluded: generated and vendored code, lockfiles, `.superpowers`, `.impeccable`, local tool state, `scripts/dev` mocks beyond dev-tooling defects.
- Method: static first. Seven reviewers read code, each with the exposure model and evidence rules. I then re-verified selected findings myself (marked "verified by lead" below). Findings not marked that way are as reported by the reviewer, who read the code but ran nothing.
- Gates run on `19b42a1`, real results:

| Gate | Result |
|---|---|
| Backend lint, format:check, typecheck, build | Pass |
| Backend test:coverage | 1318 of 1319 pass. `tests/contract/sessions.contract.test.ts` timed out at 10 s during a loaded run. Re-run alone: 6 of 6 pass in 5.9 s. Treated as a load-sensitive test (CC-033), not a defect. Coverage threshold output was not captured. |
| Frontend lint | 0 errors, 136 `no-explicit-any` warnings |
| Frontend format:check, vue-tsc, check-keys, build | Pass. Build warns that some chunks exceed 500 kB. |
| Frontend vitest --coverage | 1365 of 1365 pass. Statements 80.33%, branches 73.85%, functions 72.99%, lines 81.44%. |
| `pnpm audit --prod` (both packages) | 0 advisories |
| `pnpm audit` (all deps) | 4 moderate per package, all `minimatch` in dev tooling (DEP-039) |

- Not run: the app, the dev stack, CI, Docker builds, any reproduction. `pnpm outdated` was run but its output was not reviewed.

## 3. Findings

Format: severity, ID, title (track). Source IDs from the reviewers are in brackets. "Lead-verified" means I re-read the cited code.

### Medium

**[Medium] BUG-002: Logged `{ err }` objects serialize as `{}`, and recognition warnings go nowhere** (BUG) [A: BUG-A1, BUG-A2]
- Location: `backend/server.ts:99` and `:55`, `backend/src/core/maintenance/MaintenanceScheduler.ts:63`, `backend/src/app.ts:220`, `backend/src/core/logging/logger.ts:155-160`; `app.ts:76-86` and `:153`, `modules/recognition/index.ts:62,65`.
- Evidence: callers pass the error as metadata (`logger.error('Failed to start', { err })`). Winston `format.errors` only unwraps when the log `info` itself is an Error. `JSON.stringify` of an Error gives `{}`. The production console format prints only message and request fields. The error handler is the exception (it uses `serializeError`). Separately, Fastify is created without a `logger`, so `app.log`, which recognition uses, is a no-op. A corrupt ONNX model disables recognition with no log line while readiness stays green.
- Consequence: failed migrations, failed maintenance jobs, shutdown errors and recognition load failures leave no cause in any log.
- Remediation: add one format step that converts `info.err` and `info.error` Errors to `{ message, stack, code }` before `json()`, and print `err.message` in the production console format. Pass `createModuleLogger('Recognition')` instead of `app.log`.
- Confidence: strongly supported (code read plus known Winston behavior; not executed).

**[Medium] SEC-001: Production configuration is not validated, and an unset NODE_ENV means development mode** (SEC) [A: SEC-A6, SEC-A7; G: BUG-G5, DOC-G8, FO-G2]
- Location: `backend/src/core/config/env.ts:107-113`, `:58-59`, `:128-133`; `core/auth/tokens.ts:57-70`; `core/config/constants.ts:36`; `core/middleware/errorHandler.ts:32,107-109,124`; `backend/docs/deployment.md:161-162,189-208`.
- Evidence: startup checks only that both JWT secrets are non-empty. The deployment checklist says "at least 32 random characters" and "distinct", but neither is enforced. With equal secrets a refresh token also passes as an access token. Expiration strings are cast, not parsed, so a bad value fails on the first login with a 500. The refresh session TTL is hardcoded to 7 days. Anything other than `NODE_ENV=production` runs development mode: error responses include `detail`, `sqliteCode` and `stack`, `request.body` (login bodies with passwords) is logged to `error.log`, and CORS accepts any localhost origin with credentials. The PM2 block in `deployment.md` starts `dist/server.js` directly, with `NODE_ENV` unset. The shipped `ecosystem.config.js` does set it.
- Consequence: a misconfigured start accepts weak secrets, leaks internals to clients and writes passwords to logs.
- Remediation: in production, reject secrets under 32 characters or equal to each other, and validate expiration strings. Treat development mode as an explicit opt-in. Never log `request.body`. Change the PM2 docs to `pm2 start ecosystem.config.js` with the name `plantcare-backend`.
- Confidence: verified (code read). The development-mode effects need a start without `NODE_ENV` (assumption-dependent).

**[Medium] BUG-003: A failed server logout is undone by silent auto re-login** (BUG) [E: BUG-E1]
- Location: `frontend/src/stores/session.ts:122-130`, `:156-163`; `frontend/src/views/Login.vue:160-166`.
- Evidence: `logout()` swallows a failed `POST /auth/logout` and runs `localLogout()`, which cannot clear the httpOnly refresh cookie. After the redirect, `Login.mounted` calls `ensureAuthenticated()`, finds no token, refreshes with the surviving cookie and signs the same account back in.
- Consequence: offline, timeout, 5xx or rate-limited logout appears to work, then the account is reopened on a shared device with no message.
- Remediation: on logout failure, show a toast and keep a persisted "logged out" marker that makes `ensureAuthenticated` skip the cookie refresh until an explicit login. Or retry the logout before clearing local state.
- Confidence: strongly supported (code path read end to end; the failure trigger is assumption-dependent).

**[Medium] SEC-004: Multipart limits set only `fileSize` and `files`** (SEC) [C: SEC-C1]
- Location: `backend/src/modules/images/presentation/imageRoutes.ts:72`, `backend/src/modules/recognition/presentation/recognitionRoutes.ts:71` (lead-verified).
- Evidence: `attachFieldsToBody: true` buffers every part. The `@fastify/multipart` README (v10.1.2) states a default of 1000 parts and that multipart bypasses `bodyLimit`. The busboy 1 MB field default is from the reviewer's own knowledge, not checked in this repo. Path: authenticated user, `POST /images/:entityType/:id`, `PATCH /images/:id` or `POST /recognition/match`, up to roughly 999 text fields of 1 MB each plus a 10 MB file held in memory.
- Consequence: one hostile authenticated user can push the process toward out-of-memory. `/recognition/match` has no rate limit (PERF-005).
- Remediation: add `fieldSize: 1024`, `fields: 4`, `parts: 5` to both registrations. The only text field read is `date`.
- Confidence: strongly supported. The field size default is assumption-dependent.

**[Medium] PERF-005: `/recognition/match` has no rate limit and its sharp decode bypasses the upload semaphore** (PERF) [C: PERF-C1]
- Location: `backend/src/modules/recognition/presentation/recognitionRoutes.ts:78`, `application/MatchSnapshot.ts:35-44`; `rateLimit.ts:25` (`global: false`).
- Evidence: image routes use `uploadLimiter` (30 per 10 min per user) and a 2-slot encode semaphore. `/match` and `/confirm` have neither. Each call decodes up to 40 MP twice and re-encodes webp. The 8-slot embed queue cap applies only after the encode has run.
- Consequence: one user can saturate CPU and the libuv pool and slow every request. The login-hash impact is from reviewer knowledge, not verified.
- Remediation: add `createLimiter(..., perUserKey)` to both routes, route the decode through the shared semaphore, and reject early when the embed queue is full.
- Confidence: verified for the missing limit and semaphore. The impact is assumption-dependent.

**[Medium] BUG-006: `serve.js` proxy never ends the upstream request when the client disconnects** (BUG) [E: BUG-E2]
- Location: `frontend/serve.js:150-190` (`proxyToBackend`).
- Evidence: only `req.on("error")` is registered. No `res.on("close")` destroys `upstream` or `backendRes`. An aborted care-guide or sales stream drops only the browser-to-`serve.js` socket. The backend stream and its paid AI call continue to completion. The nginx path does not have this problem.
- Consequence: in `serve.js` deployments, repeated start-and-abort of care-guide streams leaves backend streams running.
- Remediation: `res.on("close", () => upstream.destroy())` and destroy `backendRes`. Add a `serveJs` client-abort test.
- Confidence: strongly supported. Backend reaction to a held-open socket was not read. Not applicable if only nginx is deployed.

**[Medium] DOC-007: No operator runbook, and data-deleting migrations run with no snapshot** (DOC and BUG) [G: DOC-G21, DOC-G17, FO-G1; A: BUG-A6]
- Location: `backend/docs/deployment.md:25-30,81,77`; `backend/Dockerfile:32-33,43-59,68`; `backend/package.json` scripts `db:vacuum`, `db:import`, `images:backfill`; `core/database/db.ts:74-76`; `migrations/0002_purge_orphan_images.ts`.
- Evidence: the only backup instruction is stop-and-tar. No restore, rollback, secret-rotation or failed-migration guidance exists. No migration has a `down`, and `initDatabase` migrates without a snapshot. Migration 0002 deletes files before rows. `db:vacuum`, `db:import` and `images:backfill` are `tsx` scripts. `tsx` is a devDependency, pruned from the production image. The docs say so only for backfill.
- Consequence: a Docker operator cannot vacuum or import, and a bad upgrade has no documented way back. Impact is limited because migration 0002 already ran on existing installs. Fresh restores from old backups carry the risk.
- Remediation: write the runbook (data map, backup and restore with a verification step, upgrade and rollback, secrets and what rotation does to sessions, health table). Smallest code step: copy the DB file before applying pending migrations on a non-empty database (FO-1).
- Confidence: verified (docs and code read). Image contents derived from the Dockerfile, not from a build.

**[Medium] CC-008: CI misses the locale parity gate, has no `permissions` block, and uses mutable action tags** (CC and DEP) [G: CC-G1; A: DEP-A1]
- Location: `.github/workflows/ci.yml` (frontend job lines 76-117, no top-level `permissions`), `release.yml:10,21,24`.
- Evidence (lead-verified): no `check-keys` step exists in any workflow. `CLAUDE.md`, `readme.md` and `PRODUCT.md` name it as a gate, and no vitest test compares locale keys. `ci.yml` has no `permissions`. `release.yml` has them and pins checkout by SHA, while `ci.yml` uses `@v4` tags and an unpinned `npm install -g pm2`.
- Consequence: a PR that adds a key to one locale merges green and German users see raw keys. A compromised action tag runs with the repository's default token on push builds.
- Remediation: add `pnpm run check-keys` to the frontend job, `permissions: contents: read` at the top of `ci.yml`, and pin third-party actions by SHA.
- Confidence: verified.

**[Medium] DOC-009: Operator-facing docs contradict the code** (DOC) [G: DOC-G1 to G9, G11]
Each row gives documented claim vs code truth. "Fix" is docs unless noted.

| ID | Documented | Code truth | Verdict |
|---|---|---|---|
| G1 | "9 scrapers", "5 of 9 use Chromium" (`backend/docs/index.md:85`, `setup.md:8`, `roadmap.md:33`) | 14 sources, 1 with `useChromium: true` (`scrapers/index.ts:191`). Source count lead-verified. | Docs change |
| G2 | Login cookie `Path=/api/v2/auth/refresh-token` (`api-reference.md:128-136`) | `Path=/api/v2/auth` (`refreshCookie.ts:16`) | Docs change |
| G3 | compose "does not forward" new variables (`deployment.md:88`) | compose forwards 4 of them (`docker-compose.yml:35-38`), not the other 5 | Docs change, see FO-3 |
| G4 | `IMAGE_BACKFILL_ON_START` default false, "set back to false" (`deployment.md:77`) | compose defaults to `true` (`docker-compose.yml:38`) | Open question 1 |
| G5 | memory limit 1536m (`deployment.md:20,85`) | `mem_limit: 2g` (`docker-compose.yml:47`) | Open question 2 |
| G6 | `docker compose logs` shows the same entries as the files (`deployment.md:19`) | console level is warn in production unless `LOG_TO_STDOUT`, so `Applied migration` is absent (`logger.ts:170`) | Docs change plus FO-3 |
| G7 | backend 572 tests at 88%, frontend 391 at 66% (`readme.md:32`) | gates ran 1319 and 1365 tests, frontend 81% lines | Remove the numbers |
| G8 | PM2 `dist/server.js`, name `plantcare` | `ecosystem.config.js` uses `scripts/start.js` and `plantcare-backend` | Docs change, see SEC-001 |
| G9 | `git stash && git pull && git stash drop` (`deployment.md:129`) | on a clean tree, `drop` removes an unrelated stash | Docs change (unsafe instruction) |
| G11 | setup.md lists "all environment variables" | omits `RECOGNITION_MODEL_PATH`, `API_VERSION_PATH`, lowercase `headless_browser`, `model:fetch` | Docs change |

- Confidence: verified except G7 (lexical test counts by the reviewer; my gate runs agree on the direction).

### Low

Each entry: location, evidence in brief, fix, confidence. Source IDs in brackets.

**[Low] SEC-010: Link-search results rendered as `href` with no scheme check** (SEC) [D: SEC-D1]
`backend/src/modules/moreInfo/infrastructure/PlantLinkSearchers.ts:96-102`, `sales/infrastructure/scrapeHelpers.ts:53-61`, `frontend/src/components/plants/MoreInfo.vue:49`. `resolveLink` returns `new URL(...).href` for any scheme and returns the raw string if parsing fails (lead-verified). Sales links are scheme-checked in `Sale.fromRaw`. Link-search links are not. A hostile shop page could place a `javascript:` URL that runs on click. Fix: keep only `http:` or `https:` results in `htmlSearchLinks` and add a test. Confidence: strongly supported. Precondition is control of a shop's search page.

**[Low] BUG-011: One bad scraped item can stop a source's refresh schedule until restart** (BUG) [D: BUG-D1]
`backend/src/modules/sales/application/SalesRefresher.ts:221-255`. `Sale.fromRaw` runs at line 248, outside the try that wraps only `fetchPage` (lead-verified). A non-string `title` (`ShopifyJsonStrategy.ts:46`) throws, the next run is never scheduled, and the admin recheck hides it. Fix: wrap the loop so any throw becomes a failed outcome with backoff, and type-check `name`. Confidence: verified for control flow. The trigger is assumption-dependent.

**[Low] SEC-012: Login account throttle is case-sensitive and counts all attempts** (SEC) [A: SEC-A1, SEC-A2]
`backend/src/modules/auth/presentation/authRoutes.ts:57-64` against a `COLLATE NOCASE` username column (`0001_baseline.ts:15`). The key is `account:${body.username}` (lead-verified), so case variants each get a fresh 10 attempts per 15 minutes. Anyone can also lock a known user out of new logins for 15 minutes with 10 requests. Fix: normalize the key to lowercase and count only failed attempts (or key on username plus IP). Confidence: verified.

**[Low] SEC-013: IP rate limits depend on `TRUST_PROXY_HOPS` matching the topology** (SEC) [A: SEC-A3]
`backend/src/app.ts:81`, `env.ts:137`, `docker-compose.yml:35`. Default 1 is wrong for direct exposure (spoofable `X-Forwarded-For`, limit bypass) and for an extra TLS proxy in front of nginx (one shared bucket). Fix: log the resolved IP source at startup in production and document PM2 as `TRUST_PROXY_HOPS=0`. Confidence: assumption-dependent.

**[Low] SEC-014: Guests reach the paid AI stream and share one rate bucket** (SEC) [A: SEC-A4; D: SEC-D3]
`core/middleware/auth.ts:112-119`, `authRoutes.ts:82`, `moreInfoRoutes.ts:33-47`. `POST /auth/login/guest` needs no credentials. All guests share user id 0, so all share 20 streams and 60 tickets per 15 minutes. Spend is bounded (1000 tokens per call) but has no global cap, and one guest can starve the others. Fix: decide whether guests may use the guide. If not, check the guest role in the route. Key guest buckets by IP. Confidence: strongly supported.

**[Low] SEC-015: Uploaded photos are served without auth (capability URLs)** (SEC) [C: SEC-C2; A: SEC-A8; E: SEC-E4]
`backend/src/app.ts:136-143` (static `/uploads/`, 365 d immutable), `frontend/nginx.conf`. File names include a timestamp and 48 random bits. A URL that leaked while a plant was public stays valid after it becomes private. Reviewer C rated this Medium. I rate it Low: it looks like a deliberate design (nginx comment "random file names"), it needs a leaked URL, and photos are low-sensitivity. Open question 3. Fix options: document the model and use `Cache-Control: private` for non-public entities, or serve through an authenticated route (breaks plain `<img>`). Confidence: verified for unauthenticated serving.

**[Low] SEC-016: Password change, username change and account deletion need no current password** (SEC) [A: SEC-A5]
`authRoutes.ts:110-125`, `AuthUseCases.ts:171-214`. A valid 15-minute access token suffices. Fix: require `currentPassword`. Confidence: verified.

**[Low] BUG-017: Persisted account cache is not scoped to a user; tabs do not sync logout** (BUG) [E: SEC-E1]
`frontend/src/stores/persistence.ts:178-209`, `scopedLists.ts`, `StorageService.ts`. No user id in the cache envelope. A stale tab can flush the old account's lists after logout, and the next user hydrates them as fresh (24 h). `storageService.clear()` has no try/catch, so a throw skips the redirect. Fix: store the user id and drop mismatched snapshots on hydrate, broadcast logout, wrap `clear()`. Confidence: strongly supported. Needs a shared profile and specific timing.

**[Low] BUG-018: Transient failures are treated as final** (BUG) [E: BUG-E3, BUG-E4]
`frontend/src/stores/optimistic.ts:96-110`, `stores/watering.ts` (~360-400), `utils/apiUtils.ts:208-232`, `stores/session.ts:165-205`. (a) A 30 s write timeout rolls back the optimistic item although the server may have committed, so a retry creates a duplicate. (b) After 3 failed refresh attempts caused by 5xx, 429 or network errors, the session is torn down, the cache wiped and the page reloaded, although the cookie is valid. Fix: refetch after a create timeout or send an idempotency key. Log out only on a typed 401 `RefreshError`. Confidence: verified for the code. Likelihood is low.

**[Low] SEC-019: Debug view chunk ships in the production build** (SEC) [F: SEC-F1, FO-F2]
`frontend/src/router/index.ts:35,78`, `frontend/src/views/Debug.vue:298`. The route is registered only in development mode, but the import is unconditional. `dist/assets/Debug-DaZSIl_5.js` exists in the build produced by the gate run (lead-verified). It contains a demo login literal (`demo@demo.com` / `password`, not a real secret) and unlocalized strings. Not reachable in a normal production build. Fix: `import.meta.env.DEV ? () => import(...) : null`. Confidence: verified (chunk present). Reachability needs a non-standard build mode.

**[Low] SEC-020: No Content-Security-Policy, `serve.js` sends no security headers, token also persisted in IndexedDB** (SEC) [E: SEC-E2, SEC-E3]
`frontend/nginx.conf:41-43`, `frontend/serve.js` (`sendFile`), `utils/tokenUtils.ts:73-76`. nginx sets nosniff, frame and referrer headers. `serve.js` sets none. No XSS sink was found, so this is defence in depth. Fix: add a CSP in nginx (the inline theme script needs a hash or must move to a file). Add the three headers to `serve.js`. Confidence: verified. Impact is assumption-dependent.

**[Low] BUG-021: A soft-failing later page or a sudden item collapse deactivates stored items** (BUG) [D: BUG-D2]
`BaseScraper.ts:172`, `SalesRefresher.ts:227-266`, `SQLiteSalesRepository.ts:88-94`. An empty page 2+ from a block page counts as success, and the snapshot deactivates every unseen item. Items reappear on the next good run. Fix: treat a large drop versus the previous active count as `partial`. Confidence: strongly supported.

**[Low] SEC-022: Outbound scraper hardening gaps** (SEC and BUG) [D: SEC-D2, BUG-D4]
`HttpFetcher.ts:113-121,150-157,40`, `PlantLinkSearchers.ts:59-75`, `Sale.ts:103-110`. No `maxContentLength` or redirect cap, no length caps on `name` or `link`, redirect targets not checked against `isSafePublicUrl`. `newPage` runs outside the `try` that closes the Chromium context. Chromium runs with `--no-sandbox`. All need a compromised shop. No user input reaches these URLs. Fix: 5 MB cap, `maxRedirects: 3`, field length caps, move `newPage` into the `try`, run the container as non-root. Confidence: strongly supported.

**[Low] BUG-023: `decodeURIComponent` in link scoring throws on a stray `%`** (BUG) [D: BUG-D3]
`PlantLinkSearchers.ts:31,35`. A Wikipedia title such as "100% ..." fails the whole lookup for that source and marks `search:wikipedia` as failing in health. Fix: a safe decode helper with a unit test. Confidence: verified.

**[Low] BUG-024: Watering PATCH can store a fertilizer type on a non-fertilized record** (BUG) [B: BUG-B1]
`modules/watering/infrastructure/SQLiteWateringRepository.ts:107-110`, `WateringUseCases.ts:59-70`. Create and batch create null the type unless `usedFertilizer` is true. PATCH with only `fertilizerTypeId` does not. Fix: resolve the effective flag in update, add the contract test. Confidence: verified (code).

**[Low] BUG-025: Single image delete removes the file before the row** (BUG) [C: BUG-C1]
`ImageUseCases.ts:233-234`. A failed row delete (for example SQLITE_BUSY) leaves a dangling row. The code comment says the opposite is worse, and `ImageCleanupService.purge` already uses the safe order. Fix: delete the row first. Confidence: verified.

**[Low] BUG-026: Snapshot photos never get variants unless the startup backfill is on** (BUG) [C: BUG-C4, BUG-C2, BUG-C3]
`recognition/application/ConfirmSnapshot.ts:68-73`. Photos kept through snap-to-log have `variants = 0` and no `srcset`, so lists load 1024 px images. `IMAGE_BACKFILL_ON_START` defaults to false (but see DOC-009 G4). Related low-impact races: concurrent PATCH of one image leaks a file (swept after 24 h), and the backfill update filters on `id` only. Fix: generate variants in `keepPhoto`. Confidence: verified (reading).

**[Low] PERF-027: Every plant write re-reads the whole `species` table and runs Levenshtein inside the transaction; matching crosses users** (PERF and SEC) [B: PERF-B1, SEC-B1]
`SQLitePlantRepository.ts:284-330`, `SpeciesResolver.ts:63-98`. A new resolver per call means the cache never survives a request. The table only grows. A user can create many unique names (100 chars each) and slow every later plant write. Fuzzy matching also lets one user's typo resolve to another user's spelling (minor probe of species names). The slowdown size is an estimate. Fix: prefilter in SQL or cache the index process-wide. Optionally scope matching to public or own plants. Confidence: strongly supported for structure.

**[Low] BUG-028: Graceful shutdown stalls on open SSE streams and then skips DB and browser cleanup** (BUG) [A: BUG-A4]
`backend/server.ts:61-77`, `core/sse/sseEndpoint.ts:66-75`. `app.close()` waits for hijacked responses. The 10 s timer calls `process.exit(1)` before `closeDb` and `closeBrowser`. The WAL recovers on the next start. Fix: end tracked SSE responses first and raise compose `stop_grace_period`. Confidence: assumption-dependent (Fastify 5 semantics from knowledge).

**[Low] BUG-029: Day-sensitive computeds never refresh after midnight** (BUG) [F: BUG-F1]
`components/calendar/Calendar.vue:224`, `components/plants/watering/WateringRecordModal.vue:96-111`, `WateringStatus.vue:81`. `todayKey` reads no reactive state. A page left open overnight shows a stale "today", and the add-watering modal caps the date at yesterday. `PlantOverview` already has a day tick. Fix: share it. Confidence: verified for the mechanism. The overnight scenario is assumption-dependent.

**[Low] BUG-030: Deleting a shared substrate or a component silently changes other users' data** (BUG) [B: BUG-B4]
`0001_baseline.ts:52,80-81`, `SQLiteSubstrateRepository.ts:221-228`, `SQLiteComponentRepository.ts:128-134`. A public substrate delete sets `substrate_id` to NULL on other users' plants. An admin component delete cascades out of every mix, including private ones. May be intended. Open question 4. Confidence: verified (schema and code).

**[Low] BUG-031: Dev tooling defects** (BUG) [G: BUG-G1, G2, G3, G4, G7]
`scripts/dev-up.mjs:46-50,75-91,97`, `scripts/dev/lib/session.mjs:264-276`, `scripts/dev-down.mjs:163-169`, `backend/src/core/logging/logger.ts:36`.
- Sessions share `backend/logs/combined.log` (the backend writes `process.cwd()/logs`), which contradicts the isolation claim. Fix: set `LOG_TO_STDOUT` in the spawn env.
- `dev-down` kills by PID from a session file that survives reboots, so a reused PID could kill an unrelated process tree.
- Re-running `dev-up` with a live id orphans the old stack (or crashes on Windows).
- The seed waits for `/health`, not `/health/ready`, so the recognition fixtures can be skipped silently.
- The whole parent environment is passed to the dev backend.
Confidence: strongly supported (reading only).

**[Low] CC-032: Accidental duplication that must change together** (CC) [B: CC-B1, CC-B2; C: CC-C1; D: CC-D1; E: CC-E1]
- Newest-image cover subquery and cover loading in three modules (`SQLitePlantRepository.ts:78-81,208-219`, `SQLiteSubstrateRepository.ts:240-272`, `SQLiteComponentRepository.ts:30-58`), five occurrences of the ORDER BY. Fix: shared helpers next to `IMAGE_COLUMNS` in `imageRows.ts`.
- Variant widths and naming in four places (`LocalImageStorage.ts:34,127`, `OrphanUploadSweep.ts:10,51`, `backfillImageVariants.ts:28`, `core/config/uploads.ts:47`). A new width in one place makes the orphan sweep delete the new files after 24 h (limited only by its 50% removal brake). Fix: one `VARIANT_WIDTHS` and one `variantName()`.
- Optimistic and timeout rollback in plants, substrates, components and watering stores. Fix: one helper next to `optimistic.ts` (also needed for BUG-018).
- Plants repository imports watering infrastructure and the summary logic is split across both. `TzOffsetField` is declared twice.
- Two axios wrappers (`PlantLinkSearchers.ts:55-75`, `HttpFetcher.ts:107-142`), so SEC-022 must be fixed twice.
Confidence: verified. Rule of three met for covers, variants and optimistic stores. The two axios wrappers are below it, but fix them together with SEC-022.

**[Low] CC-033: Test-suite quality gaps** (CC) [lead; E: CC-E2; D: CC-D2; F: CC-F2]
The sessions contract test timed out at 10 s under load and passed alone (flaky under contention). Frontend lint carries 136 `no-explicit-any` warnings. By file-name match only, no tests exist for ScraperHealth, SubstrateDetails, ComponentDetails, ImageUploadModal and ImageEditingModal. No tests cover BUG-003, BUG-018, BUG-006, BUG-011, BUG-023, SEC-010, BUG-024, or the HTTP retry and Chromium lifecycle (HttpFetcher is mocked in every test). Remediation: raise or isolate that test's timeout, and add one test per fix when fixing. Confidence: strongly supported.

**[Low] SEC-034: No per-user image quota; decoder surface wider than the API says** (SEC) [C: SEC-C3, SEC-C4]
`ImageUseCases.ts:105`, `imageRoutes.ts:33`, `multipartUpload.ts:37`, `LocalImageStorage.ts:249`. Disk use is bounded only by the rate limit (30 per 10 min per user). The MIME check uses the client-declared type, then sharp decodes any format its libvips build supports. Output is always re-encoded to webp, so no polyglot risk. Fix: cap images per entity and per user, check `metadata().format`. Confidence: verified for the missing cap. The decoder claim is assumption-dependent.

**[Low] BUG-035: MySQL dump sanitizer can silently corrupt data** (BUG) [C: BUG-C5, SEC-C5]
`backend/src/tools/importMysqlDump.ts:20-47`. The comment-strip regex runs over string literals, and the statement split breaks on `;` plus newline inside strings. The dump is executed as SQL in a scratch DB (only trusted operator-supplied dumps should be used). Acceptable to leave if the one-off import is done. Confidence: verified for the regex behavior.

**[Low] BUG-036: Image viewer pan is not clamped for mouse drag or pinch** (BUG) [F: BUG-F2]
`components/images/ImageModal.vue:205,271`. The photo can be dragged out of view. Fix: call `clampOffset` on both paths. Confidence: verified (reading).

**[Low] BUG-037: Small data-validation gaps** (BUG) [B: BUG-B3, BUG-B2]
`SubstrateUseCases.ts:26-29` (a part of 0.004 rounds to 0 after validation, and there is no maximum). Watering day boundaries use one client offset for all history, so `avg_interval_days` can shift by a fraction across DST. Fix: round in the schema and add `.max()`. Document the DST point. Confidence: verified (code). Not executed.

**[Low] DOC-038: Lower-impact doc drift** (DOC) [G: DOC-G10, G12 to G16, G18, G19; CC-G2 to G4]
`deployment.md:136-137` claims `pnpm start` stops on missing dependencies, but `start.js` swallows the failure. `overview.md` omits the recognition module and lists SQL files that no longer exist (`backend/database/`). `roadmap.md:65-77` lists shipped features as future work. WebP is accepted but `readme.md:28` says JPEG or PNG. `JWT_REFRESH_EXPIRATION` does not control the cookie max-age (fixed 7 days). `PRODUCT.md:25` calls the Sales tab "undecided" while it exists. `docs/README.md` omits GLOSSARY, CHANGELOG and the audits. `deploy.mjs` documents port 8080 and uses 8088. `CLAUDE.md` omits `--user collector`, and its "never run pnpm dev" rule conflicts with the readme and `scripts/update-project.js`. Seed step 07 has a false comment. Defaults: docs change, except the refresh-cookie lifetime (open question 5). Confidence: verified.

### Info

| ID | Item | Why it matters or not |
|---|---|---|
| DEP-039 | `minimatch` GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4, versions 10.2.4 to 10.2.6 (vulnerable below 11.0.1, and up to 11.0.7). Paths: eslint, `@typescript-eslint/typescript-estree`, `@vue/test-utils` > `js-beautify` > `editorconfig`. | Dev-only, 0 production advisories. The vulnerable code needs attacker-controlled glob patterns, and none are passed in lint or test runs. Unreachable. Bumping the parents is enough. |
| BUG-040 | No migration has a `down`. Migrations 0001 to 0005 are not wrapped in a transaction (0006 to 0010 are). `0005` would fail on re-run after a partial apply. | Relevant only for a restore from a pre-0005 backup. Document "restore the backup". |
| SEC-041 | The nginx container mounts all of `/data` (including `plantcare.db`) read-only, though it needs only `/data/uploads` (`docker-compose.yml:68`). | No traversal today. A future alias mistake would expose the DB. Use a subpath mount. |
| SEC-042 | Unauthenticated `/api/v2/health` returns uptime, RSS and event-loop delay. | Minor fingerprinting. Keep `/health/ready` public and trim `/health`. |
| BUG-043 | Session and health stores run raw better-sqlite3 statements on the connection Kysely transactions use. | No current trigger. Becomes a trap if a transaction body ever awaits file I/O, sharp or a timer. |
| CC-044 | Visibility is enforced in use cases, not in repository `findById` (no current leak). `numericParam` accepts `0x10` and `1e1` as ids (still authorized). Sales NEW markers persist across accounts on one browser. | No exposure found. Hardening only. |

Also reviewed and cleared (not findings): SSE tickets are single-use with 60 s TTL (so tickets in nginx logs are low risk); `:href` sale links are scheme-checked server side; `v-html` input is escaped first.

## 4. Feature and improvement opportunities

Improve existing:

| ID | Proposal | Value | Effort | Fit/Risk | Smallest scope | Out of scope |
|---|---|---|---|---|---|---|
| FO-1 | Safe backup and pre-migration snapshot. Need: DOC-007 (stop-and-tar only, migrations delete data). better-sqlite3 `backup()` and WAL are already in use. | High | Small to Medium | High fit, low risk | A compiled `backupDb` tool runnable in the image (`node dist/tools/backupDb.js`), and a copy of the DB file before applying pending migrations on a non-empty DB | Scheduling, off-site upload, uploads-folder sync, point-in-time recovery |
| FO-2 | Show "last fertilized" on the plant detail page. Need: `lastFertilizedAt` is mapped and stored (`mapping/WateringMapping.ts:26`) but no view reads it. | Medium | Small | One line in `WateringStatus`, plus two locale keys | "Last fertilized: 12 days ago" or "Never fertilized" | Reminders, schedules, due states, list badges |
| FO-3 | Compose and log parity for operators. Need: DOC-009 G3 and G6. | Medium | Small | Low risk | Forward every documented variable with its code default. Default `LOG_TO_STDOUT=true` in compose. List them in `.env.docker.example`. | Log shipping, metrics |
| FO-4 | Richer unauthenticated `/health`: migration level, free data-volume space, last sales refresh, recognition `ready/disabled/failed`. Need: a failed model load leaves readiness green (BUG-002). | Medium | Small to Medium | Medium fit for a single-instance app. Weigh against SEC-042. | Four fields | Prometheus, tracing, alerting |

New features: none met the anti-bloat gate.

Simplifications:
- FO-5: decide whether `scripts/update-project.js`, `frontend/scripts/deploy.mjs` and `bump-version:*` are still supported. `bump-version` fails midway today (`git add package-lock.json`, which pnpm does not create) and does not create the tag that `release.yml` requires. Remove what is dead, and document the release path. Value Low to Medium, Effort Small.
- Remove the Debug chunk from production builds (SEC-019).

Considered and rejected: push reminders, care schedules and round presets (no code evidence of demand); splitting the large components WaterRound, SideMenu, Calendar, ItemsOverview and PlantDetails (logic already extracted to utils, no change-safety cost found); full-text search for list filters (LIKE scans are fine at this scale, capped at 100 chars); an OpenAPI spec (already on the roadmap, not justified by evidence here); a metrics stack.

## 5. Missing documentation and open questions

Most valuable docs to write:

1. **Operator runbook** (deployment.md or a new `docs/operations.md`): data map; backup and restore with a verification step for Docker and PM2; upgrade and rollback including the 0002 note; secrets generation and what rotation does to sessions; health and troubleshooting table; which maintenance commands work in Docker.
2. **Contributor guide**: gates and what CI enforces; how to cut a release (tag `vX.Y.Z` equal to the frontend version plus a CHANGELOG section, see `release.yml:88-106`); which scripts are supported; how to add a migration, an env variable (`.env.example`, `env.ts`, setup.md, compose) and a seed step.
3. **API consumer quickstart**: curl login, cookie refresh, one cursor list call; SSE ticket plus `EventSource`; rate-limit table (50 per IP and 10 per account per 15 min, 60 tickets, 20 AI streams); versioning and breaking-change policy.

Open questions for the maintainer:

| # | Question | Options and consequences |
|---|---|---|
| 1 | Compose defaults `IMAGE_BACKFILL_ON_START=true` while the docs say false. Intended? | Keep true and fix the docs (idempotent no-op). Or default to false and match the docs, but then fresh upgrades show full-size photos until the operator acts. |
| 2 | Is `mem_limit` 2g or the documented 1536m the real target? | Decide which side changes. Matters for small hosts. |
| 3 | Are private photos meant to be protected only by unguessable URLs? | Accept and document (cheap). Or authenticated serving (breaks plain `<img>`, needs signed URLs or cookies). |
| 4 | Should deleting a shared substrate or a component be blocked while referenced? | Block with 409 and a count, or accept and document silent nulling. |
| 5 | Should `JWT_REFRESH_EXPIRATION` drive the cookie max-age? | Derive it (code change) or document "at most 7 days". |
| 6 | Should guests use the AI care guide? | If no, gate the route (also fixes the shared guest bucket). If yes, key buckets by IP. |
| 7 | Are `deploy.mjs`, `serve.js`, `update-project.js` and `bump-version:*` still supported? And is `headless_browser` (lowercase) meant to be a public variable? | Remove or document each. |

### Maintainer decisions (2026-12-06)

| # | Decision | Effect on findings |
|---|---|---|
| 1 | `IMAGE_BACKFILL_ON_START` defaults to false | Code follows the docs. Change the compose default to false (DOC-009 G4). BUG-026 then needs variants generated in `keepPhoto`. |
| 2 | Authenticated serving of uploads | SEC-015 becomes a work item. Needs cookie or signed-URL delivery for `<img>`, a visibility check per request, and an end to the 365 day immutable cache for non-public entities. |
| 3 | Guests may not use the AI care guide | Gate the more-info route on the guest role (SEC-014). Also key guest buckets by IP for the remaining guest SSE use. |
| 4 | Shared delete: public substrates use copy on use. Components still need a delete confirmation with the affected count. | BUG-030. Substrates: a plant that picks a public substrate gets a private copy, so owner edits and deletes never reach other users. Needs a migration for existing links. Components (admin delete): confirm and show how many mixes are affected. |
| 5 | Memory limit is 2g | Docs change only (DOC-009 G5). |
| 6 | Refresh cookie lifetime derives from `JWT_REFRESH_EXPIRATION` | Parse the expiration once and use it for the token, the session TTL and the cookie max-age. Part of SEC-001. |
| 7 | Remove `frontend/scripts/deploy.mjs`. Fix `bump-version:*`. Fix `scripts/update-project.js`. | FO-5. `update-project.js` must stop running `pnpm dev` against shared ports and data, to match the project rules. |

No implementation has started. These decisions are not yet in a plan file.

## 6. Changes made

None to code or docs. Created only this report. I ran `git pull --ff-only` (two upstream commits: dependency bumps and a release workflow) so the audit covered current code. The `frontend/dist` and `backend/dist` build outputs are git-ignored. Nothing was committed.

## 7. Coverage and limitations

| Area | Depth |
|---|---|
| Auth, config, middleware, pagination, SSE, migrations, plants, watering, substrate, components, images, recognition, sales, link search, stores, session, router, API layer | Read in full by a reviewer |
| Docs vs code (setup, deployment, API routes, env, seed) | Read. Every registered route matched `api-reference.md`. The `CLAUDE.md` seed table matched the scripts. |
| Frontend views and components | XSS sinks, listener cleanup, a11y labels, list windowing, locale parity read. `SideMenu`, `CalendarSettingsModal`, `SubstrateFormModal` and others skimmed. Theme CSS and dark mode only grepped. |
| Stores `substrates`, `components`, `calendar`, `adminHealth`, `layout`, `snapSettings` | Grepped only, assumed to use the same helpers |
| Individual scraper selector configs, `vectorCache.ts`, `PixelEmbedder.ts`, `error-handling.md`, `authentication.md` internals, `docs/performance-audit*.md` and `docs/superpowers/*` | Skimmed or not read |
| `.env` values, secrets | Not opened. No secret was found in tracked files by any reviewer, and none appears in this report. |

Checks not run: the app and dev stack, CI, Docker image build, load or retry behavior, screen reader and keyboard passes, `pnpm outdated` review.

Limits that matter:
- Winston, busboy, Fastify close semantics and sharp loader behavior are from general knowledge, not tested here. Confidence labels say so.
- I re-verified: SEC-012 (limiter key), BUG-011 (`fromRaw` placement), SEC-010 (`resolveLink` scheme handling), SEC-019 (Debug chunk in `dist`), CC-008 (no `check-keys`, no `permissions` in `ci.yml`), the 14 scraper sources, the multipart limits, and the sessions test re-run. Other findings are as reported by the reviewer who read the code.
- No reviewer found an area to be unsound. An absence of findings in untested areas (runtime behavior, scraper selectors, recognition model quality) is not evidence they are fine.
- Prior audits in `docs/` were not re-derived. Where findings overlap with them, the current code was the source.

## Status after the hardening batches

PR #50 is the first batch. The second hardening PR is the batch on `fix/audit-hardening-2`. The findings above stay as written.

| ID | Status | Note |
|---|---|---|
| BUG-002 | Fixed in PR #50 | The logged error format is fixed. |
| SEC-001 | Fixed in PR #50 | Production configuration is validated at startup. |
| BUG-003 | Fixed in PR #50 | A failed server logout no longer signs the user back in. |
| SEC-004 | Fixed in PR #50 | Multipart limits are set (see `MULTIPART_LIMITS`). |
| PERF-005 | Fixed in PR #50 | `/recognition/match` has a rate limit and a bounded queue. |
| BUG-006 | Fixed in PR #50 | `serve.js` ends the upstream request when the client leaves. |
| DOC-007 | Fixed in PR #50 | Runbook written; pre-migration snapshot added. |
| CC-008 | Fixed in PR #50 | CI runs the locale gate, sets `permissions` and pins actions. |
| DOC-009 | Fixed in PR #50 | Operator docs match the code. |
| SEC-010 | Fixed in PR #50 | Link-search results are scheme-checked. |
| BUG-011 | Fixed in PR #50 | One bad scraped item no longer stops a source. |
| SEC-012 | Fixed in PR #50 | Account throttle keys on account and IP. The cross-address cap is an accepted trade-off: it counts all attempts, not only failures. |
| SEC-013 | Not done | No startup log of the resolved IP source; the docs state the setting. |
| SEC-014 | Fixed in PR #50 | Guests no longer reach the AI care guide. |
| SEC-015 | Fixed in PR #50 | Private uploads use signed URLs. |
| SEC-016 | Fixed in the second hardening PR | Profile changes and account deletion need `currentPassword`. |
| BUG-017 | Fixed in the second hardening PR | The persisted cache is scoped to the user; logout syncs across tabs. |
| BUG-018 | Fixed in the second hardening PR | Transient refresh failures keep the session; timeouts refetch. |
| SEC-019 | Fixed in PR #50 | The Debug chunk is not in the production build. |
| SEC-020 | Fixed in the second hardening PR | Content-Security-Policy in report-only mode; enforcing it is a later step. Security headers also come from `serve.js`. |
| BUG-021 | Fixed in the second hardening PR | A scan that drops under half of the stored items is kept as partial once. |
| SEC-022 | Fixed in the second hardening PR | Outbound size, redirect and field limits; the browser context closes on failure. |
| BUG-023 | Fixed in PR #50 | Link scoring handles a stray `%`. |
| BUG-024 | Fixed in PR #50 | A fertilizer type is not stored on a plain record. |
| BUG-025 | Fixed in PR #50 | The single image delete no longer loses the row or the file out of order. |
| BUG-026 | Fixed in PR #50 | Snapshot photos get variants. |
| PERF-027 | Not done | The species table is still re-read on every plant write. |
| BUG-028 | Fixed in the second hardening PR | Event streams end first on shutdown; the force-exit timer is 25 s. |
| BUG-029 | Fixed in the second hardening PR | Day-based values refresh after midnight. |
| BUG-030 | Fixed in PR #50 | Substrates use copy on use; the component delete dialog shows the affected count. |
| BUG-031 | Partly fixed in PR #50 | Logs go to stdout in dev-up. The other dev tooling items are not done. |
| CC-032 | Fixed in the second hardening PR | Covers, variant widths, watering summary ownership, the optimistic helper and outbound limits are shared. The two-copy unsaved guard (CC-F1) and the cache helpers (CC-B3) stay as they are. |
| CC-033 | Fixed in the second hardening PR | Sessions test timeout and the missing frontend tests. |
| SEC-034 | Fixed in the second hardening PR | 30 photos per entity, decoded format check, 5 pending snapshots per user. |
| BUG-035 | Fixed in the second hardening PR | The MySQL dump parser ignores markers inside string literals. |
| BUG-036 | Fixed in the second hardening PR | The image viewer pan stays inside its limit. |
| BUG-037 | Partly fixed in the second hardening PR | Substrate parts are rounded and limited to 0.01 to 1000. The DST shift of the watering interval is not done (BUG-B2). |
| DOC-038 | Partly fixed in PR #50 | Most drift fixed; the rest is open. |
| DEP-039 | Info, not done | Dev-only advisories, unreachable. DEP-A1 is mostly fixed in PR #50. |
| BUG-040 | Info, not done | Migrations still have no `down` (BUG-A6). The runbook says to restore the backup. |
| SEC-041 | Fixed in PR #50 | The nginx container no longer mounts the data volume (SEC-A9). |
| SEC-042 | Fixed in PR #50 | `/health` is trimmed; details moved to the admin route (SEC-A10). |
| BUG-043 | Info, not done | Raw sqlite handle still shared with Kysely (BUG-A5). No current trigger. |
| CC-044 | Info, not done | `numericParam` still accepts `0x10` and `1e1` (BUG-B5). No exposure. |
| FO-1 | Fixed in PR #50 (snapshot only) | Pre-migration snapshot with `VACUUM INTO`. |
| FO-2 | Fixed in the second hardening PR | The plant detail page shows the last fertilization. |
| FO-3 | Fixed in the second hardening PR | Compose forwards every documented setting; logs go to stdout. |
| FO-4 | Fixed in the second hardening PR | Admin-only `GET /health/details`; public routes stay minimal. |
| FO-5 | Fixed in PR #50 | The maintainer decision on the deploy and update scripts is applied. |

Not done and not listed above: BUG-D5 (the admin recheck holds the request), PERF-B2, SEC-B1 and PERF-B1 (species catalog, see PERF-027), BUG-C2 and BUG-C3 (image races) and BUG-G8 (tooling quirks).

## 8. Conclusion

Priorities, in order: (1) fix the logging format (BUG-002); (2) validate production config and default away from development mode (SEC-001); (3) add the cheap guards: multipart limits, `/recognition/match` limiter, `javascript:` link filter, refresher try/catch, `check-keys` in CI plus `permissions` (SEC-004, PERF-005, SEC-010, BUG-011, CC-008); (4) fix the logout re-login (BUG-003); (5) write the operator runbook and the pre-migration snapshot (DOC-007, FO-1); (6) correct the operator-facing doc drift (DOC-009). The main limitation is that everything rests on static reading plus the project gates, with no runtime verification.
