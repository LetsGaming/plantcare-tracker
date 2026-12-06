---
approved: 2026-12-06T23:16:32.308Z
session: ccb4515e-3cec-4b03-b55c-b369c51a5170
status: active
---

<!-- Written by the save-plan hook. Record deviations below the plan. -->
# Plan: batch two, the left-out audit items

Source: `docs/audits/2026-12-06-full-audit.md` (finding IDs below). Batch one is PR #50 (branch `fix/audit-hardening`, CI green, not merged). This batch goes on a new branch `fix/audit-hardening-2` created from `fix/audit-hardening`, and a second PR against `main` (rebase onto `main` after #50 merges). Conventional commits, no scope, no attribution lines, one logical change per commit with its tests. Gates run once per phase, not after each edit (subagents run only targeted tests at the end of their phase).

## Context

Batch one fixed the Medium findings and the decided items. The user selected every remaining item: SEC-016, BUG-017, SEC-020, SEC-022 and SEC-034; BUG-018, BUG-021, BUG-028 and BUG-029; BUG-035, BUG-036 and BUG-037; FO-2, FO-3 and FO-4; CC-032 and CC-033.

Issues (search first, comment if one exists; no secrets): one for the `currentPassword` contract change (SEC-016), one for the `/health` change (FO-4), one for the per-entity image cap (SEC-034). Reference them in the commits, `Fixes` in the PR.

## Decisions to confirm (defaults used below)

| Topic | Default |
|---|---|
| Per-entity image cap | 30 images per plant, substrate or component. No per-user cap. |
| CSP rollout | `Content-Security-Policy-Report-Only` first, enforce in a later release. Theme script moves to a file. |
| `/health` | Public `/health` and `/health/ready` stay minimal. New admin-only `GET /health/details` carries migration level, free disk, last sales refresh, recognition state, rss and loop delay. |
| Compose logs | `LOG_TO_STDOUT` defaults to true in compose, so `docker compose logs` shows info lines. |

## Phase A: frontend transport and stores (BUG-018, CC-E1, BUG-017)

Do these first. They share files (`utils/apiUtils.ts`, `stores/session.ts`, `stores/optimistic.ts`, `stores/watering.ts`, `stores/persistence.ts`).

1. Typed errors. New `frontend/src/utils/requestErrors.ts`: `RefreshError(message, rejected)` (true only for a 401) and `RequestTimeoutError extends TypeError`, plus `isTimeout(e)`. In `stores/session.ts` (`RefreshError` at ~19-24, throws at ~186 and ~200, the `message.includes("expired")` test at ~211-213) use `rejected`. In `utils/apiUtils.ts` `handleNoAuth` (~251-279) move `requestFn()` out of the try and tear the session down only for a rejected refresh. Other refresh failures rethrow with no logout and no toast. `timeoutError()` (~67-74) returns `RequestTimeoutError`.
2. One optimistic helper in `stores/optimistic.ts`: `optimisticWrite({ isCurrent, paint, request, commit, rollback, onIndeterminate })`. Flow: paint, request, commit if current. On error: not current, rethrow. Timeout with `onIndeterminate`: refetch, fall back to rollback if the refetch fails. Otherwise rollback and rethrow. Re-express `upsertCopyOnWrite` (~87-113) and `removeCopyOnWrite` (~134-159) on it (their existing tests must pass unchanged). Port `stores/watering.ts` `addRecord`, `editRecord`, `deleteRecord` (~342-426) with `noteWrite` kept inside `paint`. `addBatch` (~441-475) refetches the touched plants' histories on a timeout and skips `deleteChunks` for a timed-out chunk. Refetch calls: `usePlantsStore().ensureMine({ force: true })`, `ensureRecords(plantId, { force: true })`.
3. User-scoped cache (`stores/persistence.ts` `write` ~155-173 and `hydrate` ~218-249). Add `TokenUtils.userIdSync()` (set in `remember()` from the decoded JWT). Cache-area envelopes carry `userId`. Hydrate drops a mismatch or a legacy envelope. A null user means no write. Keep-on-clear and kv entries are unscoped.
4. Cross-tab logout. A localStorage key `plantcare.session` with `{ event, at }` written in a try/catch on logout. A `storage` listener in `connectSessionToTransport` (`session.ts` ~268-277) runs a local-only teardown (no POST, no second `clear()`), removed in the hot-dispose block. Rewrite `localLogout` (~147-155) and the `clearAll` call in `deleteProfile` with try/catch/finally so the redirect always runs.
5. Tests: `apiRequest.test.ts` (refresh gate ~113-183: the test at ~150 needs `rejected=true`; add non-rejected refresh failure, offline retry, `RequestTimeoutError`), `sessionStore.test.ts` (500 body saying "Session expired" still retries; 401 is final; clear rejects but redirect runs; storage event), `optimistic.test.ts` (new helper contract, existing tests unchanged), `plantsStore.test.ts` and `wateringStore.test.ts` (timeout keeps and refetches), `persistence.test.ts` and `storageService.test.ts` (envelope, mismatch, null user).
6. Commits: `fix: keep the session on transient refresh failures`, `refactor: share one optimistic write helper`, `fix: refetch instead of rolling back a timed-out create`, `fix: scope the persisted cache to the signed-in user`, `fix: sign out other tabs and always finish logout`.

## Phase B: current password and upload limits (SEC-016, SEC-034)

Backend (`backend/src/modules/auth`, `modules/images`, `modules/recognition`):
1. SEC-016. `UserRepository.findById` (`domain/User.ts`, `SQLiteUserRepository.ts`; update the mock in `tests/unit/modules/auth.test.ts`). `UpdateProfileSchema` for the self route gets `currentPassword` (`z.string().min(1).max(LOGIN_PASSWORD_MAX)`). New self path in `UpdateProfileUseCase` and `DeleteProfileUseCase`: verify with `verifyPassword` (`core/auth/passwords.ts`) before anything else. A wrong value throws `ValidationError` with `fields: { currentPassword }` (HTTP 400, not 401: a 401 makes the frontend refresh and log the user out). Admin `PATCH /:id` keeps no check. Reject `id === own id` on the admin route so it cannot skip the check. `DELETE /me` reads `{ currentPassword }` from the body (the JSON parser in `app.ts` already accepts DELETE bodies). New limiter `credentialLimiter` (`createLimiter`, `perUserKey` with key `me-cred:<id>`, constant `AUTH_RATE_LIMIT.MAX_CREDENTIAL_CHANGES_PER_USER` = 10) on `PATCH /me` and `DELETE /me`.
2. SEC-034. `ImageRepository.countByEntity` (`domain/Image.ts`, `SQLiteImageRepository.ts`). Check in `UploadImageUseCase.execute` (`ImageUseCases.ts` ~105) after the access check and before `processUpload`: at 30 or more, throw `ConflictError`. `ConfirmSnapshot.keepPhoto` skips the photo silently at the cap. `LocalImageStorage.ts` (~249) reads `metadata().format` first and accepts only jpeg, png, webp (also in `MatchSnapshot.ts`). `TempSnapshotStore.put` keeps at most 5 pending snapshots per user and evicts the oldest.
3. Tests: `auth.contract.test.ts` (every existing PATCH and DELETE call needs `currentPassword: SEED_PASSWORD`; add wrong, missing, throttle, admin exempt, own-id rejected), `accountDeletion.contract.test.ts` (2 DELETE calls), `auth.test.ts` unit, `images.contract.test.ts` (the test at ~238-254 uploads 30 images to one plant and expects 429: spread it across plants, add a cap test), `images.test.ts` (UploadImageUseCase), `LocalImageStorage` format test, `tempSnapshotStore.test.ts`.

Frontend (`views/Profile.vue`, `components/profile/ProfileEditingModal.vue`, `stores/session.ts`, `utils/apiUtils.ts`, `types/userTypes.d.ts`): `EditProfile.currentPassword`; a first field in `profileFormFields` (`type: "password"`, `autocomplete: "current-password"`); required check in `editProfile`; delete confirmation asks for the password (extra input in `ProfileEditingModal`, emitted with `delete`); `ApiUtils.delete(endpoint, data?)`; new locale keys in `en.ts` and `de.ts` (`profile.field.current_password.placeholder`, `account.error_current_password_required`, `account.delete_password_label`), then `pnpm run check-keys`. Tests: `sessionStore.test.ts`, new `ProfileEditingModal` tests in `formModals.test.ts`.

Order: backend and frontend of SEC-016 land in the same PR (the PR is one deploy). Commits: `feat: require the current password for profile changes`, `feat: ask for the current password in the profile screens`, `feat: cap photos per entity and check decoded formats`, `fix: cap pending snapshots per user`.

## Phase C: backend reliability (BUG-021, BUG-028, SEC-022, BUG-035, BUG-037)

1. BUG-021. `SalesRepository.countActive(sourceKey)` (`SQLiteSalesRepository.ts`). In `SalesRefresher.complete` (~262-306): when the previous active count is at least 20 and the new snapshot has fewer than half, count a collapsed run in memory. Below 2 collapsed runs call `this.fail(source, { ...scan, failedPage: Math.max(2, scan.pages) }, runAt)` (outcome `partial`, items kept); at 2 apply the snapshot. A normal or empty run resets the counter. Tests in `salesRefresher.test.ts` (add `countActive` to `fakeRepository`) and `salesRepository.test.ts`.
2. BUG-028. `core/sse`: a registry of open `SseManager`s (add on construct, remove on end, fail, dispose or response close) and `closeAllStreams(message)`. Extract the shutdown flow of `server.ts` into `src/core/shutdown.ts` with injectable dependencies: end streams, then `app.close()`, then `releaseResources`; the force-exit timer is 25 s, `unref`'d, and runs `releaseResources` first. `docker-compose.yml` backend gets `stop_grace_period: 30s`. Tests: registry in `tests/unit/core/sseManager.test.ts`, shutdown in a new unit test.
3. SEC-022. New `backend/src/core/http/outbound.ts` exporting `OUTBOUND_LIMITS` (`maxContentLength` 5 MB, `maxBodyLength` 1 MB, `maxRedirects` 3, a `beforeRedirect` that allows only http and https). Spread into `HttpFetcher.ts` `requestWithAxios` (~107-136) and `PlantLinkSearchers.ts` `fetchJson` and `fetchHtml` (axios stays mocked by name in `shopSearchers.test.ts`). `HttpFetcher.fetchPage`: move `context.newPage()` into the `try` and guard `context.close()`. `Sale.fromRaw` (`Sale.ts` ~102-119): name at most 200 characters (truncate), link and image URL at most 2048 (reject the link, drop the image). `--no-sandbox` stays (the Dockerfile already runs as `node`). New `tests/unit/modules/httpFetcher.test.ts` (retry on 5xx, none on 4xx, type guards, `probeImage` redirect refusal, `newPage` failure closes the context, template: `tests/unit/core/health.test.ts` lazy-browser describe) and `Sale.fromRaw` cap tests.
4. BUG-035. `importMysqlDump.ts` `sanitizeDump` (~20-47) and the statement split: a small tokenizer tracking single-quoted strings (`\\`, `\'` and `''` escapes); structural regexes and the `;` split apply only outside literals; MySQL escapes inside literals are converted. Extend `tests/fixtures/mysql-dump.sql` with `--`, `;` plus newline, backticks and `\\'` inside strings, and a direct `sanitizeDump` unit test.
5. BUG-037. `SubstrateUseCases.ts` `ComponentItemSchema` (~26-29): round to 2 decimals in the schema, require at least 0.01, at most 1000 (constant), finite. Update `substrates.contract.test.ts` (~303-318, ~432) and `substrate.test.ts` (~151-170).
6. Commits: `fix: keep stored sales when a scan collapses`, `fix: end event streams before shutting down`, `fix: cap scraper responses and field sizes`, `fix: close the browser context when a page fails to open`, `fix: parse mysql dumps outside string literals`, `fix: reject substrate parts that round to zero`.

## Phase D: frontend small fixes and CSP (BUG-029, BUG-036, FO-2, SEC-020)

1. BUG-029. New mixin `frontend/src/utils/dayTick.ts` (`defineComponent` mixin like `utils/pageActive.ts`): data `dayTick` and `dayTimer`, computed `todayKey` that reads `dayTick`, midnight timer plus `visibilitychange` handler, cleanup in `beforeUnmount`. Move `msUntilNextMidnight` from `views/plants/PlantOverview.vue` (~119-125). Use the mixin in `PlantOverview.vue` (keep the data name `dayTick`: `plantOverview.test.ts` ~454 sets it), `components/calendar/Calendar.vue` (~224), `WateringRecordModal.vue` (~96-111), `WateringStatus.vue` (~81, `void this.dayTick`). New `dayTick.test.ts` (fake timers), one assertion each in the component tests.
2. BUG-036. `components/images/ImageModal.vue`: `clampOffset()` after offsets are assigned in `onTouchMove` (~205-231), `onWheelZoom` (~233-259) and `onMouseMove` (~271-278); reset `startDistance` after each applied pinch step. Tests in `imageModal.test.ts`.
3. FO-2. `WateringStatus.vue`: a fact after the interval fact, computed `lastFertilizedText` using `relativeDaysText` (`utils/wateringStats.ts` ~28-34) and `calendarDaysBetween` (`utils/localDate.ts` ~41). Keys `plantdetail.last_fertilized` and `plantdetail.never_fertilized` in `en.ts` and `de.ts`. Tests in `wateringStatusComponent.test.ts`.
4. SEC-020. Move the inline theme script of `frontend/index.html` (lines ~28-41) to `public/theme-boot.js` (a classic script, still before paint) and the boot-skeleton style to a CSS file if Ionic does not need `'unsafe-inline'` (it is kept anyway). Policy (Report-Only): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`. Add it as a header: new `frontend/security-headers.conf` included by every `add_header` location in `nginx.conf` (and a Dockerfile `COPY`), plus `SECURITY_HEADERS` (nosniff, X-Frame-Options, Referrer-Policy, the CSP) merged into `sendFile`, `sendText`, the 405, the 502 and proxy responses in `serve.js`. `/uploads/` also gets `Content-Security-Policy: default-src 'none'; sandbox`. Tests: `serveJs.test.ts` header assertions, a conventions test that `index.html` has no inline script, a text test that every nginx location with `add_header` includes the snippet.
5. Commits: `fix: refresh day-based values after midnight`, `fix: keep the image viewer pan inside its limit`, `feat: show when a plant was last fertilized`, `feat: add a content security policy in report-only mode`, `fix: send security headers from the static server`.

## Phase E: operations (FO-3, FO-4) and consolidation (CC-032)

1. FO-3. `docker-compose.yml` backend environment forwards `SALES_REFRESH_WARM_DELAY_MS`, `SALES_RETENTION_DAYS`, `SALES_PRICE_POINTS_MAX`, `UPLOAD_MAX_PIXELS` with their code defaults (`env.ts`) and `LOG_TO_STDOUT: ${LOG_TO_STDOUT:-true}`. List all forwarded variables in `.env.docker.example`. Docs: `deployment.md` (variables, logs now on stdout, the `plantcare-logs` volume only holds files when `LOG_TO_STDOUT=false`) and `operations.md`.
2. FO-4. `app.ts` `/health` (~183-222): keep `{ status }` only on the public routes, plus `/health/ready` unchanged except that a failed model load reports not ready if that is what the Docker healthcheck should see (decision: it stays ready, recognition is optional). New `GET /health/details` with `[authenticateToken, isAdmin]`: `migration` (last row of `kysely_migration`), `data_free_mb` (`fs.promises.statfs` on the DB directory, null on failure), `sales_last_refresh` (`SELECT MAX(last_success_at) FROM sales_source_state`), `recognition` (`ready`, `loading`, `disabled`, `failed`, derived from `RecognitionContext.ready`, `embedder` and `recognitionModelPath`), `rss_mb`, `event_loop_delay`. Add it to the authenticated route list in `routes.contract.test.ts` (401 without a token, 403 for a non-admin). Rework `tests/contract/health.contract.test.ts` (the first test asserts the old public shape; `platform.contract.test.ts` may too). Docs: `api-reference.md` and `deployment.md` health table. Frontend: no change (the app does not call `/health`).
3. CC-032, safe consolidations only:
   - Covers: `images/infrastructure/imageRows.ts` gains `newestImageIdSql(entityType, outerIdRef)`, `loadCoverMap(coverIds, db?)`, `loadEntityImages(entityType, ids, db?)`, `coverOf(images)`. Replace the copies in `SQLitePlantRepository.ts` (~78-81, 208-219, 247-254), `SQLiteSubstrateRepository.ts` (~134-141, 240-272), `SQLiteComponentRepository.ts` (~30-58, 90-94). Keep `entity_type` a literal and `ORDER BY upload_date DESC, id DESC`. Never cache DTOs across requests (signing reads the request context). Existing tests that must pass unchanged: `plantListRepository.test.ts` (~194-225, ~470-472 one images statement), `substrateListRepository.test.ts`, the list contract tests. Add a small integration test for the helpers.
   - Variant widths: `core/config/uploads.ts` exports `IMAGE_WIDTHS`, `GENERATED_VARIANT_WIDTHS`, `variantName` (and `variantUrl` as an alias) and `VARIANT_SUFFIX`. Use them in `LocalImageStorage.ts` (~34, ~130), `OrphanUploadSweep.ts` (~10, ~51), `tools/backfillImageVariants.ts` (~28), `ConfirmSnapshot.ts` (~78), `UploadAccess.ts` (~16), `imageDto.ts` (srcset). Parameterize the sweep test in `maintenance.test.ts` (~186-211) over `GENERATED_VARIANT_WIDTHS`.
   - Plants and watering coupling: move `plants/domain/wateringSummary.ts` to `watering/domain/wateringSummary.ts` (7 import sites; `wateringBatch.contract.test.ts` mocks the infrastructure path by string, so do not move that file); export `TzOffsetField` from `core/validation/index.ts` and use it in both use-case files.
   - Optimistic stores: done in Phase A. The shared outbound client is done in Phase C.
4. Commits: `feat: forward every documented setting from compose`, `feat: add an admin health details route`, `refactor: share the image cover queries`, `refactor: define image variant widths once`, `refactor: let the watering module own the summary`.

## Phase F: tests (CC-033) and docs

1. `sessions.contract.test.ts` ('accepts a refresh token of a closed instance...' ~129-170): per-test timeout of 30 s (matches `hookTimeout` in `backend/vitest.config.ts`).
2. Frontend tests, following `substrateOverview.test.ts` and `helpers.ts` (`storageModule`, `toastModule`, `localizationModule`, `createInstalledPinia`, `fakeJwt`): `ComponentDetails` and `SubstrateDetails` delete success and failure (watch for the stale `deletedComponent` and `deletedSubstrate` set before the call and never cleared on failure: fix in the same commit if confirmed), load error states for `ScraperHealth` and `AdminDashboard` and the empty sources state, `ImageEditingModal` delete and submit, `ImageUploadModal` submit gating, `PriceHistoryChart` empty and single point (chart library stubbed). `MenuCalendar` and `ProfileEditingModal` beyond the password test: skipped.
3. Docs for the batch: `api-reference.md` (auth `me` routes with `currentPassword`, photo cap and 409, `/health` and `/health/details`), `deployment.md`, `operations.md`, `CLAUDE.md` seed table unchanged, `docs/audits/2026-12-06-full-audit.md` gets a status note per finding (fixed in which PR).
4. Record deviations in this plan file's repo copy (`docs/plans/`) with the reason.
5. Commits: `test: give the session handover test time to boot`, `test: cover the admin and detail screens`, `docs: document the second hardening batch`.

## Execution

- Branch `fix/audit-hardening-2` from `fix/audit-hardening`. Mirror these phases into the task list (work_state). Create the three issues first.
- Parallel Sonnet agents with disjoint files: (1) Phase A frontend stores and transport; (2) Phase B backend; (3) Phase C backend (after B's auth and image files are committed, because `app.ts`, `ImageUseCases.ts` and `docker-compose.yml` overlap with E); (4) Phase D frontend (after A's `session.ts` commits for the shared `apiUtils.ts` and `Profile.vue`); (5) Phase E after C; (6) Phase F last. Shared-file rule for every agent: run `git diff -- <file>` before committing a shared file and commit only its own hunks; explicit paths, never `git add -A`.
- Lead runs full gates after each phase pair, handles security-review follow-ups, then opens the PR.

## Verification

- Backend: `pnpm run lint`, `format:check`, `typecheck`, `test:coverage`, `build`. Frontend: `pnpm run lint`, `format:check`, `pnpm exec vue-tsc --noEmit`, `pnpm run check-keys`, `pnpm exec vitest run --coverage`, `pnpm run build` (no `Debug-*.js` in `dist/assets`; the CSP header is `Report-Only`).
- Dev stack (`node scripts/dev-up.mjs --id audit-2`, never `pnpm dev`; `dev-down` after):
  1. Profile: wrong current password shows a field error and keeps the session; right password changes the password; delete asks for the password.
  2. Break the network on a plant create (timeout) and see the plant refetched, not duplicated. Stop the backend, press logout, restart: the login page does not sign the account back in.
  3. Sign in as two users in one browser profile: the second never sees the first's lists. Logout in one tab signs out the other.
  4. A plant with 30 photos refuses the 31st with a clear message; a non-image renamed `.png` is refused.
  5. `GET /health/details`: 401 anonymous, 403 for `grower`, 200 for `admin` with all fields; `/health` shows only status.
  6. Browser console with the Report-Only CSP: walk login, plants, details, sales stream, upload, dark mode, offline and PWA install; no violations (or list them).
  7. Leave a plant detail page open across a faked midnight (browser devtools clock) and see the "today" marker move; last fertilized shows on a plant with fertilizer records.
  8. `docker compose` on the dev machine is not available in CI-less form: rely on the CI Docker and PM2 jobs for the compose and nginx changes (`security-headers.conf`, `stop_grace_period`, `/uploads` proxy).

## Deviations from the plan

- The health details route lives in `backend/src/core/middleware/healthRoutes.ts`, because lint forbids fastify imports under `core/health`.
- `LocalImageStorage` still writes the small and medium variants by name, because the placeholder colour comes from the small one.
- `StorageService` is unchanged; the cache scoping is done entirely in `persistence.ts`.
- `hydrate` does not load the token itself, so a cache read before the token loads is dropped.
- Watering add, edit and delete also refetch on a timeout, not only the create.
- A timed-out `addBatch` refetches the touched plants and does not call `deleteChunks`.
- `SseManager` has an `untrack()` method instead of a close listener, because tests assert the listener count.
- The fixture rows for the dump parser went into `fertilizer_types`.
- The photo cap test seeds rows directly, because the upload rate limit also allows 30 requests.
- `execute` on the profile use cases stays as the admin or internal path and `executeSelf` is the checked path.
- The dump literal marker is written as explicit `\uE000` escapes after a security review.
- The compose `LOG_TO_STDOUT` default is true.
