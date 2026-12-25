# Architecture

## Overview

The frontend is a Vue 3 + Ionic mobile-first PWA written with the **Options API**
(no `<script setup>`; a test enforces it). State lives in **Pinia stores**, one per
data domain. Stores are the single reactive source of truth: components bind to
store state and getters, so there is no event bus and no per-component copy of
server data.

```
┌─────────────────────────────────────────────────────────────┐
│  Views / Components      Ionic Vue, Vue Router, Options API │
│                          mapState / mapActions              │
├─────────────────────────────────────────────────────────────┤
│  Stores                  Pinia: state, getters, actions,    │
│                          optimistic helper, L2 persistence  │
├─────────────────────────────────────────────────────────────┤
│  Mappers                 V2 API shapes → frontend models    │
├─────────────────────────────────────────────────────────────┤
│  ApiUtils / TokenUtils   HTTP, SSE, JWT, error handling     │
├─────────────────────────────────────────────────────────────┤
│  V2 Backend API          /api/v2/*                          │
└─────────────────────────────────────────────────────────────┘
```

Visual language, tokens, shared components and screen states are described in the
[design system](./design-system.md); this page covers data flow.

## Folder layout

```
src/
  features/<name>/   one feature: views, components, stores, mapping, types, utils, locales, index.ts
  features/index.ts  one export line per feature
  shared/            code used by more than one feature
  router/            builds the route table and the tab destinations from the features
  locales/           shared texts; merges every features/*/locales at build time
  App.vue, main.ts, components/SideMenu.vue (with its Menu* parts), views/TabsPage.vue   app shell
```

Features: `plants` (with the care guide, `moreInfo`), `watering` (records, calendar, watering round,
recognition), `substrates`, `components` (substrate component catalogue), `sales`, `admin`,
`account`.

## Adding a feature

1. Create `features/<name>/index.ts`. It exports a `FeatureManifest` (`shared/feature.ts`): `tabRoutes`
   (children of `/tabs`), `routes` (outside the tab shell) and `nav` for a tab bar and side menu entry.
   `nav` holds the label key, the idle and selected icon, and `order`, which places the tab.
2. Put views and stores in the feature folder, and texts in `locales/en.ts` and `locales/de.ts`
   (`export default { ... }`).
3. Add one line to `features/index.ts`: `export { default as <name> } from "./<name>";`.

The side menu's profile and admin entries and the sales badge are written by hand in `MenuAccountSections.vue`, `MenuNavSection.vue`
and `TabsPage.vue`.

## Layer Responsibilities

Each layer is a folder inside a feature, and inside `shared/` when several features use it.

| Layer | Folder | Responsibility |
|-------|--------|----------------|
| Views | `views/` | Page-level routing and layout |
| Components | `components/` | Reusable UI components |
| Stores | `stores/` | Data fetching, caching, mutations (see [Stores](./stores.md)) |
| Store infrastructure | `shared/stores/{pinia,persistence,optimistic,resource}.ts` | App pinia, L2 persistence plugin, optimistic helper, loading state and request coalescing |
| Services | `services/` | Stateless helpers: `ImageService`, `StorageService` (L2 driver), `ToastService`, `LocalizationService` |
| Mappers | `mapping/` | Transform V2 API responses to frontend types |
| Types | `types/*.d.ts` | TypeScript interfaces for both API and frontend |
| ApiUtils | `shared/utils/apiUtils.ts` | Fetch wrapper, error handling, SSE streams |
| Utils | `utils/` | Dates, search, config, `requestFeedback` (error toast wrapper), `markdown` (guide renderer) |

Dependencies point downwards only. The transport (`ApiUtils`) never imports a store: the
session store hands it a refresh/teardown bridge at startup (`ApiUtils.configureAuth`).
`import-x/no-cycle` enforces the absence of import cycles in lint.

## Store pattern

Every collection store (`plants`, `substrates`, `components`, `watering`, `sales`,
`moreInfo`) follows the same shape:

```
state:    items (or a dictionary), status: idle | loading | ready | error, fetchedAt
getters:  derived lists (personal, public, byId), isStale
actions:  ensureLoaded({ force })   cache-first load, concurrent callers share one request
          getXxx(id, force?)        one item, fetched when missing
          addXxx / editXxx / deleteXxx
```

Components use the stores through the Options API helpers:

```typescript
computed: {
  ...mapState(usePlantsStore, ["personalPlants", "publicPlants"]),
  plants(): Plant[] {
    return this.isPublic ? this.publicPlants : this.personalPlants;
  },
},
methods: {
  ...mapActions(usePlantsStore, ["ensureLoaded"]),
},
```

A view loads in `ionViewWillEnter` (Ionic keeps pages mounted) and renders from getters.
Every change, including an optimistic paint or a rollback, repaints through reactivity;
views never refetch after a mutation.

### Mutation strategy

| Strategy | Used by | Behaviour |
|----------|---------|-----------|
| **Optimistic** | Plants and watering (create/edit/delete) | The expected outcome is painted into the store at once (creates use a temporary **negative id**). The request runs; on success the item is swapped in place for the server resource, on failure only that item is restored. Implemented once in `shared/stores/optimistic.ts`. |
| **Pessimistic** | Substrates, admin components, profile | The request runs first; the server-confirmed resource is then upserted. |

The V2 backend returns the **full resource** from every mutation, so no follow-up fetch
is needed. `handleRequest` (`shared/utils/requestFeedback.ts`) owns the single error toast for a
failed request; views never add a second one.

## Two-tier cache

```
Component ── getter ──▶ Pinia state (L1, reactive, in memory)
                            │  ensureLoaded: hydrate once, fetch when missing or stale
                            ▼
                        l2Persistence plugin ──▶ @ionic/storage (L2, survives restarts)
```

- Stores opt in with a `persist` option listing entries `{ key, pick, apply, timestamp, keepOnClear, allowExpired, dirtyOn, version }`. Writes follow the action boundary: an entry is marked by the actions in `dirtyOn` and skipped when its `version` token is unchanged (see [Stores](./stores.md)).
  Entries use the envelope `{ data, timestamp, keepOnClear }`.
- Hydration is explicit and on demand (`store.$hydrate()`, called by `ensureLoaded`). Expired
  entries are skipped unless the entry sets `allowExpired` (sales, calendar settings).
- Writes are debounced and **only for changed data**. An entry with a fetch time is written only
  once it has one, so a store that is merely loading cannot replace a good snapshot with an empty one.
- `$reset` cancels pending writes. Ending a session calls `resetAllStores()` and clears the
  non-persistent storage, so the next account cannot see the previous one's data.
- `keepOnClear` entries (sales, calendar) survive logout; only an account deletion wipes them.

## Session

`features/account/stores/session.ts` owns the access token, the identity getters (`isAdmin`, `isGuest`,
`username`, `userId`), login, guest login, logout, profile changes and `refresh`. Refresh is
**single flight**: concurrent 401s share one request. A 401 from the refresh endpoint is final;
other failures are retried three times. The router guard reads the store and tears the local
session down through an injected redirect.

## SSE Streaming

Sales and MoreInfo data arrive via Server-Sent Events:

```
1. POST /auth/ticket           → { ticket: string }  (no body required in V2)
2. GET  /sales?ticket=…        → EventSource
3. message events              → APISale[] batch per event
4. done event                  → { total: number }
5. EventSource closed
```

MoreInfo follows the same pattern with `{ type: "link"|"ai_chunk", value }` events and a `done`
event with `{ status: "completed" }`. The stores accumulate a **draft** while a stream runs
(`incoming` for sales, `drafts` for more-info) and commit it on `done`. A failed stream leaves the
previous data untouched and never persists partial results. AI text is HTML-escaped by
`features/plants/utils/markdown.ts` before it is rendered.

## Error Handling

`ApiUtils.handleResponse` parses the V2 error envelope and throws a typed `ApiError`:

```typescript
// V2 error envelope
{ error: { type: "ValidationError", message: "...", statusCode: 400, fields?: {...} } }

// Mapped to ApiError
err.status      // 400
err.message     // "..."
err.errorType   // "ValidationError"
err.fields      // { fieldName: "reason" }
```

`handleRequest` catches failures, shows a translated toast and re-throws so views can react.
Only a `401` triggers the refresh cycle; a `403` (for example a guest attempting a write) is shown
as a normal error. `describeUserFixableError` turns `400`/`409` answers into the text for a form.
