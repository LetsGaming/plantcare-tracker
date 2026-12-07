---
approved: 2026-12-06T20:02:03.002Z
session: ccb4515e-3cec-4b03-b55c-b369c51a5170
status: active
---

<!-- Written by the save-plan hook. Record deviations below the plan. -->
# Plan: act on the 2026-12-06 audit

Source: `docs/audits/2026-12-06-full-audit.md` (finding IDs below refer to it). Branch `fix/audit-hardening`, one PR at the end (no stacked PRs). Conventional commits, no scope, one logical change per commit, no attribution lines. Gates run once at the end of each phase, not after each edit (subagents too).

## Context

The audit found no Critical or High issues, 9 Medium. The maintainer decided seven open questions (see "Maintainer decisions" in the audit). Two decisions change stored data or a public interface and need GitHub issues (search first, comment if one exists): substrate copy-on-use (Phase 4) and authenticated uploads (Phase 5). Do not put secrets or personal data in issues.

## Decisions that shape the work

| Topic | Decision |
|---|---|
| Uploads | Authenticated serving with HMAC signed URLs. nginx proxies `/uploads/` to the backend. |
| Public substrates | Copy on use. `source_substrate_id` column, copy keeps the name, no explicit copy endpoint. |
| Component delete | Admin confirmation shows how many substrate mixes are affected. |
| Guests | Blocked from the AI care guide. |
| Backfill | `IMAGE_BACKFILL_ON_START` defaults to false (compose too). |
| Memory limit | 2g stays, docs change. |
| Refresh cookie | Lifetime derives from `JWT_REFRESH_EXPIRATION`. |
| Scripts | Remove `frontend/scripts/deploy.mjs`. Fix `bump-version:*` and `scripts/update-project.js`. |

Not in this plan (no decision yet, left in the audit): SEC-016 current-password on profile change, BUG-017 user-scoped cache, BUG-018, SEC-020 CSP, BUG-021, SEC-022, BUG-028 to BUG-031 and BUG-035 to BUG-037, CC-032 duplication, CC-033 test gaps, FO-2 to FO-4. DOC-038 is only covered where listed in Phase 6.

## Phase 1: logging and configuration (BUG-002, SEC-001)

1. `backend/src/core/logging/logger.ts`: add one format step before `json()` that converts `info.err` and `info.error` Errors with `serializeError` (export it from `core/middleware/errorHandler.ts` or move it to `core/logging`). Print `err.message` in `prodConsoleFormat` (lines ~134-144). Covers all `{ err }` callers (app.ts:220, MaintenanceScheduler.ts:63, SalesRefresher.ts, HttpFetcher.ts, and others).
2. Recognition logging: `app.ts:153` passes `app.log` (no-op, Fastify has no `logger`). Pass an adapter over `createModuleLogger('Recognition')`. Calls use pino order `(obj, msg)` (`recognition/index.ts:62,65`, `ConfirmSnapshot.ts:75,82`, `EmbedImages.ts:48,73`, `recognitionRoutes.ts:29`). The adapter maps `(obj, msg)` to `(msg, meta)`.
3. `backend/src/core/config/env.ts` `loadConfig` (after line ~115): in production reject JWT secrets shorter than 32 characters or equal to each other. Parse `JWT_EXPIRATION` and `JWT_REFRESH_EXPIRATION` once (a small duration parser, `jsonwebtoken`-compatible strings) and fail at startup on bad values.
4. Refresh lifetime: use the parsed refresh duration for the token, the session TTL (`core/auth/sessions.ts`, `USER_SESSION_POLICY`) and the cookie max-age (`authRoutes.ts:78`, replacing `REFRESH_COOKIE_MAX_AGE_MS` in `constants.ts:36`). Guest policy (1 h) stays.
5. Development mode becomes explicit: errors with `detail`, `sqliteCode` or `stack`, and logged `request.body` (`errorHandler.ts:108,124,134-138`) only when `NODE_ENV=development`. Never log `request.body` (log keys only). Unset `NODE_ENV` behaves like production for responses and CORS (`app.ts:109-116`).
6. Tests: new `tests/unit/core/logger.test.ts` (capture with a winston stream transport), extend `tests/unit/core/envConfig.test.ts` (pass `NODE_ENV: 'production'` plus long secrets, existing tests use 1-char secrets and stay green), update `refreshCookie`/contract tests for the derived lifetime.
7. Commits: `fix: log error causes`, `fix: validate production config`, `fix: derive refresh lifetime from config`.

## Phase 2: backend guards and small fixes

Each item is a separate commit with its own test.

| Finding | Change | Files |
|---|---|---|
| SEC-004 | `limits: { fileSize, files: 1, fields: 4, fieldSize: 1024, parts: 5 }` | `images/presentation/imageRoutes.ts:72`, `recognition/presentation/recognitionRoutes.ts:79-82` |
| PERF-005 | `createLimiter(..., perUserKey)` on `/match` and `/confirm`, route the sharp work in `MatchSnapshot.ts:30-59` through the images upload semaphore (`images/infrastructure/semaphore.ts`, `createSemaphore`), reject early when the embed queue is full | `recognitionRoutes.ts:87-89`, `MatchSnapshot.ts` |
| SEC-014 | Guest role check in the more-info route (`isGuestRole`, `ForbiddenError`). Key guest buckets by IP for the guest SSE tickets (`perUserKey` in `core/middleware/rateLimit.ts:41-42`) | `moreInfoRoutes.ts:33-47`, `authRoutes.ts` ticket limiter |
| SEC-012 | Normalize the account limiter key (`trim().toLowerCase()`), count failed attempts only or key on username plus IP | `authRoutes.ts:57-64` |
| SEC-010 | `resolveLink` returns null for non-http(s) results (add the `HTTP_LINK` check from `Sale.ts:61`), remove the `!` in `htmlSearchLinks` | `sales/infrastructure/scrapeHelpers.ts:53-61`, `PlantLinkSearchers.ts:96-103` |
| BUG-011 | Wrap the `Sale.fromRaw` loop in `scan` so a throw becomes a failed outcome via `fail()`. Type-check `name` | `SalesRefresher.ts:221-258`, `Sale.ts:110` |
| BUG-023 | Safe decode helper in `PlantLinkSearchers.ts:31,35` | same |
| BUG-024 | Resolve the effective `usedFertilizer` in PATCH and null the type when false | `watering/infrastructure/SQLiteWateringRepository.ts:107-110` |
| BUG-025 | Delete the row first, then the files | `images/application/ImageUseCases.ts:233-234` |
| BUG-026 | Generate variants in `keepPhoto` | `recognition/application/ConfirmSnapshot.ts:68-73` |

Tests extend: `tests/contract/images.contract.test.ts` (upload helper lines 25-39), `recognition.contract.test.ts`, `moreInfo.contract.test.ts`, `auth.contract.test.ts`, `tests/unit/modules/sales.test.ts` (resolveLink describe at 221), `salesRefresher.test.ts`, `shopSearchers.test.ts` (axios mock via `vi.hoisted`), `watering.contract.test.ts:365-380`, and `unit/core/rateLimit.test.ts` pattern for limiter tests.

## Phase 3: frontend, serve.js, CI

1. BUG-003: a persisted "logged out" marker in the `kv` area (`StorageService.set/get/remove`, survives `clear()`). Set in `localLogout` (`stores/session.ts:139-146`), checked in `ensureAuthenticated` (`:214-218`) so no cookie refresh runs until an explicit login or guest login clears it. Toast when the server logout fails. Tests in `sessionStore.test.ts`.
2. BUG-006: in `frontend/serve.js` `proxyToBackend` (~162-200) destroy `upstream` and `backendRes` on `res.on("close")`. Add a proxy test with a fake `http.createServer` backend (own spawn, `BACKEND_PORT` set, `freePort()` helper) in `serveJs.test.ts`.
3. SEC-019: `const Debug = import.meta.env.DEV ? () => import("@/views/Debug.vue") : null` in `router/index.ts:35`. Check `dist/assets` has no `Debug-*.js` after the build.
4. CC-008: `ci.yml` gets top-level `permissions: contents: read`, a `pnpm run check-keys` step between Format check and Tests in the frontend job, third-party actions pinned as `@<sha> # vX` (style of `release.yml`), pinned `pm2` version.
5. Commits: `fix: keep the user logged out after a failed logout`, `fix: stop the proxied request when the client disconnects`, `fix: keep the debug view out of production builds`, `chore: tighten ci permissions and run the locale check`.

## Phase 4: substrate copy-on-use (BUG-030) and component delete confirmation

Open an issue first (stored data and behavior change).

Backend:
1. Pre-migration snapshot (FO-1, smallest scope): before applying pending migrations on a non-empty DB (`core/database/db.ts:72-76` `applyMigrations`), copy the DB file next to itself. Needed because 0011 repoints data.
2. Migration `0011_substrate_copy_on_use.ts`, registered in `migrations/index.ts`, in one `db.transaction()`: add `substrates.source_substrate_id INTEGER REFERENCES substrates(id) ON DELETE SET NULL` plus index `(user_id, source_substrate_id)`; for each distinct `(plants.user_id, substrate_id)` where the substrate owner differs, insert a private copy (same name, `is_public = 0`), copy `substrate_components`, set `source_substrate_id`, repoint that user's plants; assert zero cross-owner references remain. No image copies (files are deleted by URL). Update `core/database/schema.ts` (`SubstratesTable`, line 39), `tests/integration/migrations.test.ts` (name list ~22-33, plus a 0011 test in the `migrateTo('0010_...')` style), `backend/docs/database.md`.
3. `SubstrateRepository.cloneFor(sourceId, ownerId, trx?)` and `findOwnCopyOf(sourceId, userId)` in `SQLiteSubstrateRepository.ts` (reuse `insertMix`, line 47).
4. Plants: replace `assertSubstrateUsable` and `isSubstrateUsableBy` (`PlantUseCases.ts:66-75,113,137-139`, `SQLitePlantRepository.ts:341-348`) with a resolver inside the same transaction as plant create or update: own substrate keeps its id, a foreign public one resolves to the user's existing copy or a new one, anything else 404. Drop the "turned private" exception. Simplify `visibleSubstrate` (`SQLitePlantRepository.ts:83-85`). Fix the stale comment in `SQLiteUserRepository.ts:88-90`.
5. Components: `ComponentRepository.countSubstratesUsing(id)` (`COUNT(DISTINCT substrate_id)` across all owners, uses `idx_substrate_components_component`), admin-only `GET /components/:id/usage` in `componentRoutes.ts` and `componentController.ts`.

Frontend:
6. `stores/components.ts` loads the usage count; `ComponentDetails.vue` and `ComponentEditingModal.vue` pass `deleteConsequence` (new keys in `locales/en.ts` and `de.ts`, then `pnpm run check-keys`).
7. `stores/plants.ts` (`addPlant`, `editPlant`, ~315-381) replaces the optimistic substrate ref with the server's returned ref and marks the substrates `mine` list stale. `SubstratePickerField.vue`: hide public rows whose `source_substrate_id` is already in mine (expose the field in `types/substrateTypes.d.ts` and `mapping/SubstrateMapping.ts`), hint "A private copy is created for your plant."

Seed and tests:
8. `scripts/dev/seed/steps/04-plants.mjs`: add one or two cross-owner plants (for example collector plant on the grower's public "Peat free basic").
9. Update tests listed by the explorer: `plants.contract.test.ts` (`substrate access` describe ~692-800), `accountDeletion.contract.test.ts:37-92` (foreign plant keeps its copy, not null), `unit/modules/plants.test.ts` (mock repo, 281-352), `substratePickerField.test.ts:236`, plus new clone, migration and usage-endpoint tests.
10. Commits: `feat: snapshot the database before migrating`, `feat: copy public substrates when a plant uses them`, `feat: confirm component delete with affected mixes`.

## Phase 5: authenticated uploads with signed URLs (SEC-015)

Open an issue first (public interface and cache behavior change).

1. New `backend/src/core/auth/signedUrl.ts`: `sign(path, exp, viewerId)` and `verify(...)` with `crypto.createHmac('sha256', key)` and `timingSafeEqual`. Key derived from `JWT_SECRET` with a fixed domain separator (no new env var). `exp` is day-quantized (end of the current UTC day plus one day) so URLs stay stable for a day.
2. Add the viewer to `requestContext` (`core/middleware/requestId.ts`, which already carries `origin`). Sign in `toPublicImageUrl` consumers: `imageRows.ts:28` (`imageRowToDto`), `SQLiteImageRepository.ts:24`, `ImageUseCases.ts:129`, and every srcset entry in `modules/images/domain/imageDto.ts:25-36` (160 and 480 variants, `variantUrl` in `core/config/uploads.ts:47-48`).
3. Replace the static registration (`app.ts:133-143`) with `GET /uploads/:type/:file`. Rule: find the image row by stored path (strip a trailing `-160` or `-480`) and its entity (`SQLiteImageEntityLookup`); public entity serves without a signature (`Cache-Control: public, max-age=86400`, no `immutable`); private entity needs a valid signature whose viewer is the owner (`Cache-Control: private, max-age=3600`); anything else 404. Stream with `reply.sendFile` or `createReadStream`, `path.basename` as in `resolveLocalPath`. Add an IP limiter via `createLimiter`.
4. Migration `0012_image_url_index.ts`: index on `images(image_url)`. Lookup tries the exact stored path first, then a suffix match for legacy absolute URLs.
5. nginx (`frontend/nginx.conf:95-107`): `location /uploads/` becomes `proxy_pass http://backend_api` (keep the repeated security `add_header` lines). Drop the `plantcare-data:/data:ro` mount from the frontend service in `docker-compose.yml:14-15,67-68` (also closes SEC-041). `serve.js` already proxies `/uploads/`.
6. Service worker (`frontend/vite.config.ts:45-70`): `CacheFirst` with `matchOptions: { ignoreSearch: true }` or a cache key plugin that drops the query, so one file is one entry. Update `pwaConfig.test.ts`. `clearRuntimeCaches` on logout already wipes it.
7. Frontend: `stores/plants.ts:78-84` compares `cover?.url`. Compare the URL without its query (add one helper in `utils/`), and check `componentsStore` and `substratesStore` for the same pattern and `:key` use.
8. Tests to update: `httpCaching.test.ts:143-148`, `imageVariants.contract.test.ts:74-95` (variants now need a signature for private entities), the three URL regexes in `images.contract.test.ts` (59, 166, 555), `publicImageUrl.test.ts`, `imageDto.test.ts`. New tests: signature valid, expired, tampered, wrong viewer, public without signature, entity flipped to private, traversal, legacy absolute URL.
9. Commits: `feat: sign upload urls`, `feat: serve uploads through the backend`, `chore: stop mounting uploads into nginx`.

## Phase 6: docs, compose, tooling

1. `docker-compose.yml:38`: `IMAGE_BACKFILL_ON_START` default false. Docs: `backend/docs/deployment.md` (lines 20,85 memory 2g; 19 logs; 77 backfill; 88 forwarded variables; 129 replace `git stash && git pull && git stash drop` with `git pull`; 189-208 PM2 via `ecosystem.config.js`, name `plantcare-backend`), `backend/docs/index.md:85`, `setup.md:8`, `roadmap.md:33` (14 sources, one with Chromium), `api-reference.md:128-136` (cookie path `/api/v2/auth`), `readme.md:32` (drop test counts), env list gaps (`RECOGNITION_MODEL_PATH`, `API_VERSION_PATH`, `model:fetch`). Also document the new upload and substrate behavior in `api-reference.md` and `database.md`.
2. Operator runbook (DOC-007): data map, backup and restore, upgrade and rollback, secret rotation, health table, which maintenance commands work in Docker.
3. Remove `frontend/scripts/deploy.mjs` (not referenced by package scripts or READMEs; update `docs/performance-audit.md:570` and `docs/superpowers/plans/2026-10-12-perf-scaling.md:286,420` mentions).
4. Fix `frontend/scripts/bump-version.js`: drop `package-lock.json` from `git add`, create and push the `vX.Y.Z` tag, check the CHANGELOG section (matches `release.yml`).
5. Fix `scripts/update-project.js`: remove the `testProject()` smoke test that runs `pnpm run dev` (lines ~227-300), keep dependency updating.
6. Dev tooling quick wins (BUG-031): `LOG_TO_STDOUT: "true"` in the `dev-up.mjs` spawn env (lines 80-91), so sessions stop sharing `backend/logs/combined.log`.
7. Commits: `docs: correct operator documentation`, `docs: add operator runbook`, `chore: remove the legacy frontend deploy script`, `fix: make the version bump script create the release tag`, `fix: stop the update script running the dev server`.

## Execution

- Create the branch, mirror these phases into the task list, work the phases in order 1, 2, 3, 6, then 4 and 5 (they touch disjoint areas, so they can run in parallel subagents on Sonnet in separate worktrees, then merge).
- Subagents do not run tests. The lead runs the gates once per phase.
- After a compaction, read this file and the task list first.

## Verification

Gates (project CLAUDE.md), at the end of each phase and once more at the end:
- Backend: `pnpm run lint`, `format:check`, `typecheck`, `test:coverage`, `build`.
- Frontend: `pnpm run lint`, `format:check`, `pnpm exec vue-tsc --noEmit`, `pnpm run check-keys`, `pnpm exec vitest run --coverage`, `pnpm run build`. Confirm `dist/assets` has no Debug chunk.

End-to-end on the isolated stack (`node scripts/dev-up.mjs --id audit-fix`, never `pnpm dev`; stop with `dev-down`):
1. Sign in as `grower`. Plant photos load (signed URLs in the network panel). The same private URL without its signature returns 404. A signed private URL used by `collector` returns 404. A public plant photo loads for the guest without a signature.
2. Cross-owner substrate: as the collector, attach the grower's public substrate to a plant. The plant shows a private copy with the same mix. The grower renames and then deletes the original. The collector's plant is unchanged.
3. As `admin`, open a component used in several mixes and press delete: the dialog shows the affected count.
4. Guest login: the care guide returns 403. A normal user still streams a guide.
5. Break logout (stop the backend before pressing logout, then restart it): the login page does not sign the account back in.
6. Start the backend with short or equal JWT secrets and `NODE_ENV=production`: it exits with a clear message. Force a startup failure: the log now shows the cause.
7. `serve.js` path: abort a care-guide stream and check the backend stops it (proxy test covers this).
8. Run the migration on a copy of a DB with cross-owner plants: pre-migration snapshot file exists, zero cross-owner references after.

## Deviations from the plan

- The pre-migration snapshot uses `VACUUM INTO` instead of a file copy, because it gives a consistent file while the database is open.
- The Debug import also checks `MODE === "development"`, because vitest runs with `DEV` true.
- Signing happens in `toImageDto` and in the upload response, not in the repository.
- The viewer id is set in `authenticateToken` on the request context.
- The service worker uses a `cacheKeyWillBeUsed` plugin instead of `matchOptions` to ignore the signature.
- The account throttle keys on account and IP, with a cross-address cap of 100 that excludes registration.
- The match queue is bounded with its own counter.
- Unused packages (Capacitor, Cypress, terser, `@fastify/static`) were also removed, which the plan did not list.
- The CI smoke tests upload through the API.
