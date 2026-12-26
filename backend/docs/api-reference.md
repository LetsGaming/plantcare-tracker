# API Reference

## Base URL

```
/api/v2
```

## Response Format

Timestamps in response bodies are Unix epoch **milliseconds** (integers): plant, substrate and watering dates and the sales fields. Two exceptions: the `date` of an image object is epoch **seconds**, and the source-health timestamps (`/sales/health`) and the upload response's `date` are strings. Request bodies take dates as documented per endpoint (the watering `date` accepts seconds, milliseconds or an ISO string; the image `date` form field is epoch milliseconds).

All endpoints return a consistent JSON envelope:

```json
// Success (200 / 201)
{ "data": { ... } }

// No Content (successful DELETE, logout)
// → 204, empty body

// Error
{
  "error": {
    "type": "ValidationError",
    "message": "Invalid plant data",
    "statusCode": 400,
    "fields": { "name": "Name is required" }
  }
}
```

The `fields` property is only present on `ValidationError` (400) responses and maps each invalid input field to its specific problem.

Failures that are the client's doing never answer `500`:

| Cause | Status | Type |
|-------|:------:|------|
| Malformed JSON body | `400` | `ValidationError` |
| JSON body over 100 kb | `413` | `PayloadTooLargeError` |
| Unique constraint (duplicate component in a substrate, username taken) | `409` | `ConflictError` |
| Foreign key constraint (unknown `componentId`) | `400` | `ValidationError` |
| Upload that is not a decodable image | `400` | `ValidationError` |

A request from a disallowed `Origin` is answered normally without CORS headers.
Preflights allow `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE` and `OPTIONS` with credentials, so a frontend on another origin can edit and delete.

Mutating endpoints (POST / PATCH / PUT) respond with the **full resource** in the same shape a subsequent GET would return, so clients never need a follow-up fetch after a write. POST additionally sets a `Location` header pointing at the created resource. Watering writes answer with the changed record or records plus the affected watering summaries (see [Watering](#watering-apiv2watering)).

## Paged lists

`GET /plants`, `/substrates`, `/components` and `/watering/plant/:plantId` are keyset-paged and share one envelope:

```json
{ "data": { "items": [ ... ], "next_cursor": "eyJz...", "total": 137 } }
```

- `next_cursor` is `null` on the last page. Pass it back unchanged as `cursor` (as `before` on the watering history). Cursors are opaque, bound to the `sort` that issued them, and survive inserts and deletes between pages.
- `total` is present on the **first page only** (a request without a cursor) and counts all rows matching the same filter.
- `limit` defaults to **30** and is clamped to **100** (the watering history defaults to 50).

| Query parameter | Applies to | Meaning |
|-----------------|------------|---------|
| `limit` | all lists | Page size, a positive integer, clamped to 100 |
| `cursor` | all lists | The previous page's `next_cursor`; a malformed cursor, one from another `sort`, or one over 512 characters answers `400` |
| `q` | plants, substrates, components | Case-insensitive contains search, at most 100 characters (`400` beyond). Plants match the name (and the species name in the `mine` scope), substrates and components the name |
| `sort` | plants, substrates (`created` \| `name`), components (`name`) | `created` is newest first, `name` is A to Z (case-insensitive); ties break on the id. An unknown value answers `400` |
| `scope` | plants, substrates | `mine` or `public`; see below |
| `tz_offset` | plants | Viewer time zone, see [Plants](#plants-apiv2plants) |

**Scopes.** `scope=mine` lists the caller's own rows, `scope=public` lists every public row of every owner (including the caller's own public rows). The default is `mine` for signed-in users and `public` for guests and anonymous plant readers. A guest asking for `scope=mine` gets an empty page, not an error.

## Caching and compression

- List and detail reads (plants, substrates, components, watering history, sales summary and detail) answer `Cache-Control: private, no-cache` plus a weak `ETag`. Send it back as `If-None-Match` to get `304 Not Modified` with no body when nothing changed.
- `GET /watering/fertilizer-types` and `GET /components/fineness-levels` answer `Cache-Control: private, max-age=3600`.
- Responses of 1 KB or more are compressed with brotli or gzip according to `Accept-Encoding`. The ETag is computed over the uncompressed body. SSE streams are never compressed.
- Uploaded image files under `/uploads` are served by the backend (nginx only proxies them). Files of public entities answer `Cache-Control: public, max-age=86400`, files of private entities `Cache-Control: private, max-age=3600`. Both carry a weak `ETag` and `Last-Modified`, and answer `304 Not Modified` to a matching `If-None-Match`. See [Images](#images-apiv2images).

## Authentication Header

```
Authorization: Bearer <accessToken>
```

See [Authentication](./authentication.md) for the full token flow.

## Roles

Three roles exist: `admin`, `user`, `guest`. **Guests are read-only**: every mutating route (POST / PATCH / PUT / DELETE) across all modules answers `403` for guest tokens, enforced once before routing. Guests may still call the session endpoints (`/auth/login/guest`, `/auth/refresh-token`, `/auth/ticket`, `/auth/logout`). Admin-only routes are marked in the tables below.

**Status codes.** `401` always means the credential is missing, invalid, expired or its session has ended (clients refresh or sign in again). `403` always means the caller is authenticated but not allowed. `404` is used instead of `403` where a `403` would reveal that a private resource exists. `429` answers an exceeded rate limit.

---

## Auth: `/api/v2/auth`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| POST | `/register` | none | Create a new account |
| POST | `/login` | none | Login with username + password |
| POST | `/login/guest` | none | Login as guest (read-only) |
| POST | `/refresh-token` | cookie | Get a new access token |
| POST | `/ticket` | JWT | Get a one-time SSE ticket |
| POST | `/logout` | cookie | Invalidate session |
| PATCH | `/me` | JWT | Update own profile (needs `currentPassword`) |
| PATCH | `/:id` | admin | Update any user other than yourself |
| DELETE | `/me` | JWT | Delete own account (needs `currentPassword`) |

Login endpoints are rate-limited in a 15-minute window. `/register` and `/login` count per IP (50), per account and IP (10) and, for `/login` only, per account across all addresses (100). The cross-address cap counts every attempt, not only failures. `/register` is not part of the cross-address cap. Guest logins are limited per IP.

Sessions are persisted in the database (table `sessions`), so they survive a server restart. Each login has its own session id (`sid`) shared by its access and refresh tokens; a user keeps at most 3 sessions (the oldest is ended), the shared guest account up to 1000. Tokens issued before sessions were persisted carry no `sid` and answer `401`, which signs those users out once.

### POST `/register`

```json
// Request
{ "username": "alice", "password": "mypassword" }

// Response 201  (Location: /auth/me)
{ "data": { "id": 5, "username": "alice" } }
```

`username` is 3 to 64 characters. `password` is at least 8 characters and at most 72 bytes (UTF-8), because legacy bcrypt hashes ignore anything longer. The same rules apply to `PATCH /me` and `PATCH /:id`. Login only requires non-empty values (password up to 1024 characters) so accounts created under earlier rules keep working.

Errors: `400` (missing fields or limits, with `fields`), `409` (username taken)

### POST `/login`

```json
// Request
{ "username": "alice", "password": "mypassword" }

// Response 200
{ "data": { "accessToken": "eyJ..." } }
// + Cookie: refreshToken=...; HttpOnly; SameSite=Strict; Path=/api/v2/auth
```

The refresh cookie is scoped to the `/api/v2/auth` routes so it is never sent with regular API calls. Logout also clears the cookie under the older paths `/api/v2/auth/refresh-token` and `/`. Errors: `400` (missing fields), `401` (invalid credentials)

### POST `/login/guest`

No request body required.

```json
// Response 200
{ "data": { "accessToken": "eyJ..." } }
```

### POST `/refresh-token`

Requires the `refreshToken` cookie (sent automatically by the browser). Answers `401` when the cookie is missing, invalid, expired or its session has ended. The new access token belongs to the same session.

```json
// Response 200
{ "data": { "accessToken": "eyJ..." } }
```

### POST `/ticket`

Issues a one-time ticket (60 s validity) for authenticating SSE streams; see [Authentication](./authentication.md). Available to every role including guests. Rate limited per user (`429`).

```json
// Response 200
{ "data": { "ticket": "a3f9b2c1..." } }
```

### POST `/logout`

Invalidates the session server-side (the refresh cookie is scoped to
`/auth`, so it reaches this endpoint) and clears the `refreshToken` cookie
on the current path as well as on legacy paths from earlier releases.

```
// Response 204: no body
```

### PATCH `/me`

Updates the authenticated user's own profile. `currentPassword` is required, plus at least one of `username`, `password`.

```json
// Request: change username
{ "currentPassword": "mypassword", "username": "new_alice" }

// Request: change password (confirmation required)
{ "currentPassword": "mypassword", "password": "newpass", "passwordConfirmation": "newpass" }

// Response 200
{ "data": null }
```

A rename onto an existing username answers `409`. Any profile change invalidates **all** existing sessions. The client must log in again, which is why the response carries no resource. Errors: `400`, `404`

A wrong or missing `currentPassword` answers `400` with `fields.currentPassword` (not `401`, which would make the client refresh and sign out). Attempts on `PATCH /me` and `DELETE /me` are limited per user to 10 per 15-minute window (`AUTH_RATE_LIMIT.MAX_CREDENTIAL_CHANGES_PER_USER`); more answer `429`.

`PATCH /:id` (admin) needs no password. It answers `400` when the id is the caller's own id: use `/me` for that.

### DELETE `/me`

Deletes the caller's account, its data and its image files. The JSON body carries the password.

```json
// Request
{ "currentPassword": "mypassword" }

// Response 204: no body
```

A wrong or missing `currentPassword` answers `400` with `fields.currentPassword`. The per-user limit of `PATCH /me` applies.

---

## Plants: `/api/v2/plants`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| GET | `/` | optional | Paged list, `scope=mine` (default for users) or `scope=public` |
| GET | `/:id` | optional | Single plant with all images |
| POST | `/` | JWT | Create plant |
| PATCH | `/:id` | JWT | Update plant (owner only) |
| DELETE | `/:id` | JWT | Delete plant (owner only) |

`GET /` takes the [paged list parameters](#paged-lists) (`limit`, `cursor`, `q`, `sort=created|name`, `scope=mine|public`) and `tz_offset`. Anonymous callers and guests only see `scope=public`. `GET /:id` answers `404` for a private plant the caller does not own.

`tz_offset` is the viewer's UTC offset in **minutes east of UTC** (`-new Date().getTimezoneOffset()` in a browser), an integer from `-840` to `840`; it defaults to `0`. It decides which local calendar days the watering summary counts. `POST` and `PATCH` take it in the JSON body as well; anything else, or a value out of range, answers `400`.

`tz_name` is an optional IANA time zone name (`Europe/Berlin`), accepted wherever `tz_offset` is. When it names a known zone, every date is counted with the offset that applies on that date, so summer time does not shift the average, and `tz_offset` is only validated. Any other value is ignored and `tz_offset` applies.

### Plant Object

The list items and the detail share one shape; the detail adds `images`.

```json
{
  "plant_id": 1,
  "plant_name": "Monstera deliciosa",
  "user_id": 2,
  "is_public": true,
  "created_at": 1704067200000,
  "species_name": "Monstera deliciosa",
  "substrate": { "substrate_id": 1, "substrate_name": "Aroid Mix" },
  "cover": {
    "id": 3,
    "url": "http://localhost:5000/uploads/plant/img-a1b2.webp?exp=1717286400&v=2&sig=9f2c...",
    "srcset": "http://.../img-a1b2-160.webp?exp=...&v=2&sig=... 160w, http://.../img-a1b2-480.webp?exp=...&v=2&sig=... 480w, http://.../img-a1b2.webp?exp=...&v=2&sig=... 1024w",
    "width": 1024,
    "height": 768,
    "placeholder": "#4a6b3c",
    "date": 1717236000
  },
  "image_count": 4,
  "watering": {
    "last_watered_at": 1717236000000,
    "last_fertilized_at": 1716000000000,
    "avg_interval_days": 6.5
  },
  "images": [ { "id": 3, "url": "...", "...": "oldest first, detail only" } ]
}
```

- `species_name` is `null` when the plant has no species, `substrate` is `null` without a substrate.
- `cover` is the newest image (an [image object](#image-object)) or `null`; `image_count` counts all images. List items carry no `images` array.
- `watering` is the watering summary: `last_watered_at` and `last_fertilized_at` in epoch milliseconds (or `null`), `avg_interval_days` the mean gap in local days between distinct watering days (unrounded, `null` with fewer than two such days). It is filled **only for the owner**: in `scope=mine` and in the owner's detail. In `scope=public` (including the caller's own public plants) and for other viewers it is `null`, which means "unknown", not "never watered".
- `created_at` is epoch milliseconds (the cursor still keys on the stored seconds).

### POST `/`

```json
// Request
{
  "name": "Monstera deliciosa",
  "species": "Monstera deliciosa",
  "substrateId": 1,
  "isPublic": false
}

// Response 201  (Location: /plants/7)
{ "data": { "plant_id": 7, "plant_name": "Monstera deliciosa", "...": "full Plant Object" } }
```

Only `name` (1 to 100 characters) is required. `species` (up to 100 characters) and `substrateId` (a positive integer) are optional; an empty or `null` species and a `null` substrateId leave the field unset, so `{ "name": "Monstera" }` is a valid request.

A `substrateId` must name a substrate that is public or owned by the caller. A missing substrate and another user's private one both answer `404` (`Substrate not found`), and nothing is written.

**Copy on use.** A plant only ever uses a substrate of its own owner. When `substrateId` names another user's public substrate, the API creates a private copy for the plant's owner (same name and mix, no photos, `source_substrate_id` set to the original) and stores the copy on the plant. If the owner already has a copy of that original, it is reused. The response therefore carries the copy's id in `substrate.substrate_id`, not the id that was sent. Later edits or deletion of the original do not change the copy or the plants that use it.

Errors: `400` (validation), `401`, `403` (guest), `404` (substrate not usable)

### PATCH `/:id`

All fields optional (at least one required). Only the owner can update. `"species": ""` or `"species": null` clears the species, `"substrateId": null` clears the substrate. A new `substrateId` follows the same rule as on create, including copy on use: the response carries the id of the copy.

```json
// Request
{ "name": "Monstera", "isPublic": true }

// Response 200
{ "data": { "plant_id": 7, "...": "full updated Plant Object" } }
```

Errors: `400`, `401`, `403` (guest), `404`

### DELETE `/:id`

```
// Response 204: no body
```

Errors: `401`, `403` (guest), `404`

---

## Watering: `/api/v2/watering`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| GET | `/fertilizer-types` | JWT | List all fertilizer types |
| GET | `/plant/:plantId` | JWT | Paged history of a plant, newest first |
| GET | `/:id` | JWT | Single record |
| POST | `/:plantId` | JWT | Create record |
| PATCH | `/:id` | JWT | Update record |
| DELETE | `/:id` | JWT | Delete record |
| POST | `/batch` | JWT | Create one record per plant in a single transaction |
| POST | `/batch/delete` | JWT | Delete several records in a single transaction |

All reads and writes are scoped to plants the caller owns (ownership is checked in SQL; a foreign plant or record answers `404`). Mutations answer `403` for guests.

### Watering Record Object

```json
{ "id": 15, "plant_id": 1, "date": 1717236000000, "used_fertilizer": true, "fertilizer_type_id": 1 }
```

`date` is epoch milliseconds. `fertilizer_type_id` is `null` without fertilizer. `GET /fertilizer-types` returns `{ "data": [{ "fertilizer_id": 1, "fertilizer_name": "organic" }] }` (`Cache-Control: private, max-age=3600`).

### Watering Summary Object

The same summary the plant list carries, computed for the plant after the write:

```json
{ "last_watered_at": 1717236000000, "last_fertilized_at": null, "avg_interval_days": 6.5 }
```

Epoch milliseconds, `avg_interval_days` is `null` with fewer than two distinct local days. The local day boundary comes from `tz_offset` (minutes east of UTC, `-840` to `840`, default `0`), sent in the JSON body of POST, PATCH, `/batch` and `/batch/delete` and in the query of DELETE. The optional `tz_name` goes in the same place and replaces the fixed offset, see [Plants](#plants-apiv2plants).

### GET `/plant/:plantId`

Paged with the [shared envelope](#paged-lists), but the cursor parameter is `before` and the default page size is 50 (maximum 100). Items are ordered newest first (`date DESC`, then id) and are [watering records](#watering-record-object). `total` is on the first page only. The ETag/304 behaviour of the other lists applies.

```
GET /api/v2/watering/plant/1?limit=50&before=<next_cursor>
```

### POST `/:plantId`

```json
// Request (all fields optional)
{ "date": 1719388800000, "usedFertilizer": true, "fertilizerTypeId": 1, "tz_offset": 120 }

// Response 201  (Location: /watering/15)
{ "data": { "record": { "id": 15, "...": "Watering Record Object" }, "summary": { "...": "Watering Summary Object" } } }
```

`date` accepts a Unix timestamp (seconds or milliseconds) or an ISO string and defaults to now. `fertilizerTypeId` can be `null`.
Errors: `400` (invalid body or date, with `fields`), `401`, `403` (guest), `404` (plant not found or not owned)

### PATCH `/:id`

At least one of `date`, `usedFertilizer`, `fertilizerTypeId` is required (`tz_offset` optional).

```json
// Response 200
{ "data": { "record": { "...": "updated record" }, "summary": { "...": "recomputed summary" } } }
```

### DELETE `/:id?tz_offset=120`

```json
// Response 200 (not 204: the client needs the new summary)
{ "data": { "summary": { "...": "summary of the record's plant" } } }
```

### POST `/batch`

```json
// Request
{
  "date": 1719388800000,
  "tz_offset": 120,
  "entries": [
    { "plantId": 1, "usedFertilizer": true, "fertilizerTypeId": 1 },
    { "plantId": 2, "usedFertilizer": false }
  ]
}

// Response 201
{ "data": { "records": [ { "id": 15, "...": "in entry order" } ], "summaries": { "1": { "...": "summary" }, "2": { "...": "summary" } } } }
```

`entries` holds 1 to 200 items with distinct `plantId`s. The batch is all or nothing and the summaries are read inside the same transaction. `summaries` is keyed by plant id (strings in JSON); a key can be missing for a plant deleted concurrently.
Errors: `400` (invalid body, empty, over 200 entries or duplicate plant), `401`, `403` (guest), `404` (any plant not found or not owned, nothing is created)

### POST `/batch/delete`

```json
// Request
{ "ids": [15, 16], "tz_offset": 120 }

// Response 200
{ "data": { "summaries": { "1": { "...": "summary of each affected plant" } } } }
```

`ids` holds 1 to 200 record ids; all or nothing.
Errors: `400`, `401`, `403` (guest), `404` (any record not found or not owned, nothing is deleted)

After a `5xx` on a write, clients should refetch the plant instead of retrying a POST blindly.

---

## Substrates: `/api/v2/substrates`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| GET | `/` | JWT | Paged list, `scope=mine` (default) or `scope=public` |
| GET | `/:id` | JWT | Single substrate (own or public) with images and mix |
| POST | `/` | JWT | Create substrate (optionally with its mix) |
| PATCH | `/:id` | JWT | Update name, visibility and/or the mix |
| DELETE | `/:id` | JWT | Delete substrate (owner only) |

`GET /` takes the [paged list parameters](#paged-lists) (`limit`, `cursor`, `q`, `sort=created|name`, `scope`) and `component_id` (a positive integer): only substrates containing that component, within the chosen scope. A "used in" view that wants own and public substrates calls both scopes and dedupes by id. Guests default to `public`; their `scope=mine` is an empty page.

A private copy made by copy on use (see [Plants](#plants-apiv2plants)) is an ordinary private substrate of its owner. It lists under `scope=mine` with `is_public: false` and a `source_substrate_id`. Its owner may rename it, change its mix, make it public or delete it like any other substrate. `source_substrate_id` is `null` for substrates that are not copies, and it becomes `null` when the original is deleted.

`GET /:id` answers `404` for a private substrate the caller does not own. Mutations require ownership; a foreign or unknown substrate answers `404` (not `403`), guests get `403`. Every mutation responds with the full, freshly read substrate detail.

### Substrate list item

```json
{
  "id": 1,
  "name": "Aroid Mix",
  "user_id": 2,
  "is_public": true,
  "source_substrate_id": null,
  "created_at": 1704067200000,
  "cover": { "id": 9, "url": "...", "srcset": "...", "width": 1024, "height": 768, "placeholder": "#6b5a3c", "date": 1717236000 },
  "component_count": 4
}
```

### Substrate Object (detail)

The detail keeps its longer field names:

```json
{
  "substrate_id": 1,
  "substrate_user_id": 2,
  "substrate_name": "Aroid Mix",
  "is_public": true,
  "source_substrate_id": null,
  "substrate_created_at": 1704067200000,
  "cover": null,
  "images": [],
  "components": [
    { "component_id": 1, "component_name": "Perlite", "component_fineness": "coarse", "component_parts": 2.5 }
  ]
}
```

`cover` is the newest image or `null`; `images` are oldest first.

### POST `/`

```json
// Request: name required, components optional (written in the same transaction)
{ "name": "Aroid Mix", "isPublic": false, "components": [ { "componentId": 1, "parts": 2.5 } ] }

// Response 201  (Location: /substrates/1)
{ "data": { "substrate_id": 1, "...": "Substrate Object" } }
```

### PATCH `/:id`

At least one field is required. `components` **replaces** the whole mix (one transaction, at most 100 distinct entries); `removedComponents` removes single components. Sending both answers `400`.

```json
// Request
{ "name": "Updated Mix", "isPublic": true, "components": [ { "componentId": 1, "parts": 3 } ] }
// or: { "removedComponents": [3] }

// Response 200
{ "data": { "substrate_id": 1, "...": "full updated Substrate Object" } }
```

Each `parts` value is rounded to 2 decimals first and must then lie between `0.01` and `1000`, so `0.004` answers `400`.

---

## Components: `/api/v2/components`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| GET | `/` | JWT | Paged catalogue, sorted by name |
| GET | `/fineness-levels` | JWT | All fineness levels |
| GET | `/:id` | JWT | Single component with its images |
| POST | `/` | **admin** | Create component |
| PUT | `/:id` | **admin** | Update component |
| GET | `/:id/usage` | **admin** | Number of substrates that use the component |
| DELETE | `/:id` | **admin** | Delete component |

The component catalogue is global, so all mutations are admin-only (`403` otherwise). `GET /` takes `limit`, `cursor` and `q` (name contains) of the [paged lists](#paged-lists); the only sort is `name` (case-insensitive, A to Z).

### Component list item and detail

```json
{
  "id": 5,
  "name": "Perlite",
  "fineness_id": 1,
  "fineness_name": "coarse",
  "cover": { "id": 12, "url": "...", "srcset": "...", "width": 1024, "height": 768, "placeholder": "#c9c4b8", "date": 1717236000 },
  "images": [ { "id": 12, "...": "oldest first, detail only" } ]
}
```

`GET /fineness-levels` returns `{ "data": [ { "fineness_id": 1, "fineness_name": "coarse" } ] }` with `Cache-Control: private, max-age=3600`.

### POST `/` and PUT `/:id`

The request body names the fineness by id (`fineness`), the response carries `fineness_id` and `fineness_name`.

```json
// Request
{ "name": "Perlite", "fineness": 1 }

// Response 201  (Location: /components/5)
{ "data": { "id": 5, "name": "Perlite", "fineness_id": 1, "fineness_name": "coarse", "cover": null, "images": [] } }
```

### GET `/:id/usage`

Admin only. Counts the distinct substrates that contain the component, of every owner. Private copies made by [copy on use](#substrates-apiv2substrates) count too. An unknown component answers `404`. The response carries `Cache-Control: no-store`.

```json
// Response 200
{ "data": { "substrate_count": 3 } }
```

### DELETE `/:id`

```
// Response 204: no body
```

---

## Images: `/api/v2/images`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| POST | `/:entityType/:entityId` | JWT | Upload image |
| GET | `/:entityType` | JWT | List images for entity (`?entityId=<id>`), oldest first |
| PATCH | `/:id` | JWT | Replace file and/or update date |
| DELETE | `/:id` | JWT | Delete single image by image id |
| DELETE | `/:entityType/:entityId` | JWT | Delete all images for an entity |

These routes manage image records. The bytes are served by a separate route outside the versioned API base path, `GET /uploads/:type/:file` (see [Serving files](#serving-files)). Clients address files by the `url`, `srcset` and variant URLs of the image object.

`entityType` must be one of: `plant`, `substrate`, `component`. Every route checks the caller against the entity the image belongs to:

| Entity | Read (list) | Write (upload, update, delete) |
|--------|--------------------|--------------------------------|
| plant, substrate | owner, or anyone when public | owner only |
| component | any signed-in user | admin only |

Image URLs in responses are absolute. The database stores only the path (`/uploads/plant/<file>.webp`); the origin comes from `PUBLIC_BASE_URL` when set, otherwise from the request's own origin. For a signed-in caller (guests included) every URL also carries a signature query, see [Serving files](#serving-files). Deleting a plant, substrate or component also deletes its image rows and files, variants included.

A plant, substrate or component holds at most **30** photos (`MAX_IMAGES_PER_ENTITY`); one more upload answers `409`. A private entity the caller does not own, and an unknown entity, answer `404`. A write to a public entity owned by someone else answers `403`. Mutations answer `403` for guests. Uploads of an unsupported type, larger than **10 MB**, corrupt, or above the pixel cap (`UPLOAD_MAX_PIXELS`, default 40 million pixels) answer `400`. The decoded format must be JPEG, PNG or WebP, whatever the file name or content type says. Multipart limits: one file, 4 fields of at most 1024 bytes each, 5 parts (`MULTIPART_LIMITS`); a request above them answers `400`.

**Rate limit:** uploads (`POST`) and `PATCH` requests share one bucket of **30 per 10 minutes per user**; date-only PATCHes count. The 31st request answers `429` with the standard error envelope (`type: TooManyRequestsError`).

**Variants:** every stored image has three webp files: `<name>.webp` (max 1024 px wide, the `url`), `<name>-480.webp` and `<name>-160.webp`. Images are never upscaled, so a smaller source gives variants no wider than itself. Variants are encoded from one decode of the upload; EXIF orientation is applied and metadata is stripped. Images stored before variants existed are served as the single file until `pnpm run images:backfill` (or `IMAGE_BACKFILL_ON_START`) creates the variants, see [Deployment](./deployment.md#image-variants).

### Image object

Plant, substrate and component DTOs embed this shape as `cover` and `images`; the list and PATCH responses add `entityType`.

```json
{
  "id": 3,
  "url": "http://localhost:5000/uploads/plant/1717-monstera-a1b2.webp?exp=1717286400&v=2&sig=9f2c...",
  "srcset": "http://localhost:5000/uploads/plant/1717-monstera-a1b2-160.webp?exp=...&v=2&sig=... 160w, http://localhost:5000/uploads/plant/1717-monstera-a1b2-480.webp?exp=...&v=2&sig=... 480w, http://localhost:5000/uploads/plant/1717-monstera-a1b2.webp?exp=...&v=2&sig=... 1024w",
  "width": 1024,
  "height": 768,
  "placeholder": "#4a6b3c",
  "date": 1719388800
}
```

| Field | Meaning |
|-------|---------|
| `url` | Absolute URL of the 1024 px file; carries `exp`, `v` and `sig` for a signed-in caller |
| `srcset` | `"<160 url> 160w, <480 url> 480w, <url> 1024w"`, or `null` for images without variants (only the single file exists) |
| `width`, `height` | Pixel size of the 1024 px file after rotation; `null` for legacy images |
| `placeholder` | Dominant colour as `#rrggbb`, usable as a loading background; `null` for legacy images |
| `date` | Capture date in epoch **seconds** (the one date in the API that is not milliseconds) |

### Serving files

`GET /uploads/:type/:file` streams a stored file. It sits at the server root, not under `/api/v2`. `:type` is `plant`, `substrate` or `component`. The `<name>-160` and `<name>-480` variants use the access rule of their base image.

| Case | Needs | Answer |
|------|-------|--------|
| Image of a public entity (components always, plants and substrates when public) | nothing | `200`, `Cache-Control: public, max-age=86400` |
| Image of a private entity | `exp`, `v` and `sig` query parameters issued to the owner | `200`, `Cache-Control: private, max-age=3600` |
| Unknown file, unsupported name or type, missing signature, wrong or expired signature, signature of another viewer | | `404` |

The `404` is the same for every refusal, so nothing reveals that a private file exists. Responses carry a weak `ETag` and `Last-Modified`; a matching `If-None-Match` answers `304`. The route has its own rate limit of 1500 requests per minute per IP.

`GET /uploads/sales/<sha256 of the shop URL>.webp` serves the cached copy of a shop photo. These are public: no signature, `Cache-Control: public, max-age=86400`.

**Signed URLs.** The API signs every upload URL in image objects for a signed-in caller, including guests. Anonymous callers get unsigned URLs, which only work for public entities. The signature is an HMAC-SHA256 over the path, `exp` and `v`. The key is derived from `JWT_SECRET`, so rotating `JWT_SECRET` invalidates all signatures of private image URLs until clients fetch their lists again. `v` is the id of the viewer the URL was issued to, and it must be the owner of the private entity. `exp` is the end of the next UTC day (unix seconds), so the same URL is returned for a whole UTC day and browser and service worker caches stay warm. A URL is valid for 24 to 48 hours after it is issued. Clients must not build or alter these URLs.

### GET `/:entityType?entityId=1`

```json
// Response 200: not paged, oldest first
{ "data": [ { "id": 3, "...": "Image object", "entityType": "plant" } ] }
```

### POST `/:entityType/:entityId`

Request: `multipart/form-data` with the file field `image` (JPEG, PNG or WebP) and an optional text field `date`: the capture time as an integer in epoch **milliseconds**, between 2000-01-01 and 24 hours from now (`400` otherwise). Without it the EXIF date is used, then the upload time.

```json
// Response 201  (Location: /images/plant?entityId=1)
{
  "data": {
    "path": "http://localhost:5000/uploads/plant/1717-monstera-a1b2.webp",
    "date": "2024-06-01 10:30:00"
  }
}
```

**Processing pipeline:**
1. Capture date: the `date` field, else EXIF (`DateTimeOriginal`, `CreateDate`, `ModifyDate`, `GPSDateStamp`), else upload time
2. Filename anonymized (strips PII keywords like `iphone`, `admin`, `desktop`)
3. Decoded once, rotated by EXIF orientation, limited to 1024px width (no upscaling)
4. Encoded to three WebP variants (160, 480 and 1024px wide) at quality 78
5. Saved to `NAS_PATH/<entityType>/<timestamp>-<name>-<random hex>.webp` plus the `-160` and `-480` files; the placeholder colour is taken from the 160px variant

If any variant cannot be written, all files of the upload are removed and the request fails. Unreadable images answer `400`; storage errors (for example a full disk) answer `500`.

### PATCH `/:id`

`multipart/form-data`; provide a new `image` file and/or a `date` field (epoch milliseconds, at least one required: `400` otherwise, `400` for an invalid date).

```json
// Response 200
{ "data": { "id": 3, "url": "...", "srcset": "...", "width": 1024, "height": 768, "placeholder": "#4a6b3c", "date": 1719388800, "entityType": "plant" } }
```

The date is validated before any file is processed. When a new file is uploaded, the previous file and its variants are deleted from disk only after the database points at the new one; if the database update fails, the new files are removed instead.

### DELETE `/:id` and DELETE `/:entityType/:entityId`

```
// Response 204: no body
```

`DELETE /:entityType/:entityId` removes the image rows first and then the files. A failing row delete answers `500` and leaves everything in place; a file that cannot be removed is logged and does not fail the request.

---

## Recognition: `/api/v2/recognition`

Identifies a plant from a photo of it by comparing the photo with the caller's own plant photos.

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| GET | `/status` | JWT | Whether a recognition model is loaded |
| POST | `/match` | JWT | Match a photo against the caller's plants |
| POST | `/snapshots/:id/confirm` | JWT | Water the chosen plant and optionally keep the photo |

Only photos up to **10 MB** whose decoded format is JPEG, PNG or WebP are accepted (`400` otherwise). The same multipart limits as image uploads apply. Mutations answer `403` for guests.

### GET `/status`

```json
// Response 200
{ "data": { "available": true } }
```

### POST `/match`

Request: `multipart/form-data` with field `image`. The photo is rotated by its EXIF orientation, resized and held
as a snapshot for 10 minutes. `candidates` lists up to five of the caller's plants, best first; a `score` at or
above `threshold` counts as a confident match.

```json
// Response 200
{
  "data": {
    "snapshotId": "7b0c0f6e-...",
    "threshold": 0.97,
    "candidates": [{ "plantId": 12, "score": 0.98 }]
  }
}
```

Answers `503` when no model is loaded and `429` when the embedder is busy or too many matches already wait. `/match` and `/snapshots/:id/confirm` each allow 60 requests per user per 15 minutes (`USER_RATE_LIMIT.MAX_RECOGNITION`); more answer `429`. Each user keeps at most 5 pending snapshots; a new one evicts the oldest.

### POST `/snapshots/:id/confirm`

Consumes the snapshot (once, only by the user who created it; otherwise `404`).

```json
// Request
{ "plantId": 12, "usedFertilizer": false, "fertilizerTypeId": null, "keepPhoto": true }
// Response 201
{ "data": { "recordId": 55, "imageId": 301 } }
```

`keepPhoto` defaults to `true`; `imageId` is `null` when the photo is not kept, also when the plant already holds 30 photos. A `plantId` the caller does not own answers `404`.

---

## Sales: `/api/v2/sales`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| GET | `/` | ticket | SSE replay of every active sale stored in the database |
| GET | `/summary` | JWT | Counts for the NEW badge and staleness checks |
| GET | `/:id` | JWT | One sale with its price history |
| GET | `/health` | admin | Health of every scrape source |
| POST | `/health/:key/check` | admin | Start a refresh of one source in the background |

Sales are scraped **in the background** by a refresher (see `SALES_REFRESH_*` in [Setup](./setup.md)) and stored in the database. No request triggers a scrape: the stream and the two read routes only read what the refresher stored. A freshly started server warms its sources shortly after listening (`SALES_REFRESH_WARM_DELAY_MS`), so the first seconds can return an empty list.

### Sale object

Times are epoch milliseconds.

```json
{
  "sale_id": "abc123",
  "sale_name": "Monstera",
  "sale_seller": "Foliage Dreams",
  "sale_link": "https://...",
  "sale_image_url": "https://...",
  "sale_old_price": 39.9,
  "sale_new_price": 19.9,
  "sale_discount_pct": 50,
  "sale_first_seen_at": 1717236000000,
  "sale_scraped_at": 1717239600000
}
```

`sale_image_url`, `sale_old_price` and `sale_discount_pct` are `null` when unknown. `sale_image_url` is the URL of the server's own copy of the photo (WebP, at most 480 px wide, see [Serving files](#serving-files)) once it exists, else the shop URL. The server downloads each photo after the refresh that found it and deletes the copy when the item is pruned. With `LOW_MEMORY` it keeps no copies. `sale_first_seen_at` is when the item first appeared and drives the NEW flag on the client; `sale_scraped_at` is the last scrape that saw it.

### GET `/` (SSE replay)

```
GET /api/v2/sales?ticket=<one-time-ticket>
Accept: text/event-stream
```

A missing, unknown, used or expired ticket answers `401`.

```
data: [{"sale_id":"abc123", "...": "Sale object"}, ...]

event: done
data: {"total":42}

event: error
data: {"message":"Stream interrupted"}

: heartbeat
```

The server replays the active items newest first (by `sale_first_seen_at`), 100 per event, then sends `done`. A cold database ends with `done {"total":0}` and no error; `summary.refreshed_at === null` tells a client the sources were not warmed yet. A heartbeat (`: heartbeat`) is sent every 20 seconds. Because the data comes from the database, every reconnect repeats the full replay at the same cost.

### GET `/summary`

`since` is optional (epoch milliseconds, default `0`; anything else answers `400`).

```json
// GET /api/v2/sales/summary?since=1717000000000
{ "data": { "total": 420, "new_since": 12, "refreshed_at": 1717239600000, "latest_first_seen_at": 1717239000000 } }
```

`total` counts active items, `new_since` the active items first seen after `since`. `refreshed_at` is the latest successful refresh of any source (else the latest time an item was seen, `null` when nothing was ever stored). Cheap enough to poll for the tab badge; `ETag`/304 applies.

### GET `/:id`

```json
{ "data": { "sale_id": "abc123", "...": "Sale object", "history": [ { "price": 22.9, "observed_at": 1716000000000 }, { "price": 19.9, "observed_at": 1717239600000 } ] } }
```

`history` holds at most the 30 most recent price points (`SALES_PRICE_POINTS_MAX`), oldest first. An unknown id answers `404`.

**Supported shops:** Foliage Dreams, White Leaf Plants, Palmenmann, Plant Circle, PLNTS, Green Me Up, Jungle Leaves, Potflourri, Harmony Plants, Foliage Factory, PlantThatPlant, Grow Jungle, Blattmanufaktur, MG-Plants.

### Source health (admin)

`GET /api/v2/sales/health` requires a Bearer token of an admin user (401 without a token, 403 for other roles).

```json
{
  "data": [
    {
      "source_key": "jungleLeaves",
      "kind": "sales",
      "seller": "Jungle Leaves",
      "status": "ok",
      "active_strategy": "shopifyJson",
      "last_item_count": 3,
      "consecutive_failures": 0,
      "last_success_at": "2026-10-06T10:00:00.000Z",
      "last_failure_at": null,
      "last_error": null,
      "issues": [{ "code": "images_missing", "affected": 12, "total": 19 }],
      "updated_at": "2026-10-06T10:00:00.000Z",
      "checking": false
    }
  ]
}
```

- `checking`: `true` while a refresh of this source runs, started by the schedule or by an admin.
- `status`: `ok` (primary extraction strategy works and the data is sound), `degraded` (a fallback strategy carries the source, or `issues` is not empty), `failing` (no strategy produced usable data) or `unknown` (not scraped yet).
- `kind`: `sales` for the shops above, `search` for the plant link searchers used by `/care/links`. Search rows use the key `search:<shop>`.
- `active_strategy`: `shopifyJson`, `jsonLd`, `selector` or `heuristic`.
- `last_error` keeps the most recent failure reason after a recovery. Show it only while `status` is not `ok`.
- `issues`: field-level problems found in the latest page 1 scrape, as `{ code, affected, total }` objects. The list always reflects the latest run and is empty again once the source recovers. Search rows always have an empty list. Codes:
  - `images_missing`: more than 20% of the items have no image (`affected` of `total` items).
  - `images_unreachable`: sample image URLs do not answer with an `image/*` response (`affected` of `total` probed URLs, both failing).
  - `old_price_missing`: more than 20% of the items have no old price.
  - `names_missing`: more than 20% of the items have no name.

`POST /api/v2/sales/health/:key/check` starts a refresh of that one source and answers `202` at once with `{ "data": { "key": "jungleLeaves", "checking": true } }`. The refresh runs in the background within the shared scrape limits, so it can be queued behind running scrapes, and stores the items it finds. Poll `GET /health` until `checking` is `false`, then read the result from that row. While a refresh runs, another call starts nothing new. Unknown or `search` keys answer 404.

---

## Care: `/api/v2/care`

| Method | Path | Auth | Description |
|--------|------|:----:|-------------|
| GET | `/` | token | Sourced care profile of a species' genus |
| GET | `/links` | token | Shop and reference links for a species |

Both take `species` (the plant's species field) and `name` (the plant's name), max. 100 characters each; at least one must be filled. Cultivar names, `sp.`, hybrid marks and text in parentheses are understood.

Which plant is meant: a `species` that holds more than the genus wins. Otherwise `name` counts when it starts with that genus, or with a known genus when `species` is empty. A word counts as a species only if the Kew data or the variety catalogue has it; other words name the variety. The catalogue (`backend/care/varieties/<genus>.json`) maps trade names to species, and `backend/care/variegation.json` lists the kinds of variegation.

### `GET /care?species=Alocasia&name=Alocasia+Black+Velvet+Pink+Variegata&lang=en`

`lang` picks German for `de*` and English otherwise; without it the first valid `Accept-Language` entry counts. `data` is `null` when there is no profile for the genus. A species or cultivar unknown to the Kew data still gets the genus profile.

```json
{
  "data": {
    "identity": {
      "genus": "Alocasia",
      "species": "reginula",
      "variety": "Black Velvet",
      "variegation": ["pink variegated"],
      "label": "Alocasia reginula 'Black Velvet', pink variegated"
    },
    "notes": [
      { "section": "light", "text": "…", "kind": "grower", "appliesTo": "Black Velvet", "sources": ["https://…"] }
    ],
    "genus": "Alocasia",
    "species": "Alocasia reginula",
    "fields": {
      "light": { "text": "…", "sources": ["https://…"] },
      "temperature": { "text": "…", "sources": ["https://…"], "minC": 16, "maxC": 29 },
      "toxicity": { "text": "…", "sources": ["https://…"], "level": "toxic" }
    },
    "nature": {
      "scope": "species",
      "family": "Araceae",
      "lifeform": "epiphyte",
      "climate": "wet tropical",
      "areas": ["Mexico Southeast"],
      "records": 60,
      "speciesCount": null,
      "tempC": [20, 27],
      "humidity": [70, 88]
    },
    "attribution": [{ "name": "GBIF", "citation": "…", "url": "https://www.gbif.org", "license": "…" }]
  }
}
```

`notes` holds advice for the species, the variety and each variegation, in that order. `appliesTo` is the name of that group as shown to the user, and `kind` is `science` or `grower`. Notes only add text: the toxicity level always is the genus profile's.

`fields` always holds `light`, `water`, `humidity`, `temperature`, `substrate`, `fertilizer`, `toxicity` and `problems`. A `text` of `null` means there is no reliable source. A toxicity `level` of `unknown` does not mean safe. `nature` describes the weather where the plant grows wild, not an indoor target; `scope` says whether the ranges are the species' or the genus'. It is `null` without species data.

### `GET /care/links?species=…&name=…`

```json
{
  "data": {
    "links": [
      { "source": "jungleLeaves", "sourceName": "Jungle Leaves", "url": "https://…", "title": "Monstera deliciosa", "match": "exact", "price": 12.5, "onSale": true }
    ]
  }
}
```

Sources are every sale shop whose robots.txt allows its search, plus Wikipedia, GBIF and RHS. A shop with a matching item in the stored sales is answered from there, with `price` and `onSale`, and is not asked. Other results are stored for 7 days, "no link" included; a failed or throttled request is not stored. Each source gets one request at a time, and a `429` pauses it for 15 minutes.

`match` is `exact` (the variety or species with the same variegation) or `related` (the same variety in another variegation, or the same species); exact links come first. A title of another species or variety is never linked. Shops are searched by genus and variety or species, reference sources by species where known. A shop whose stored offer is only `related` is still searched. The route is rate limited per user (`429`), and a guest gets stored results only.

---

## Health Endpoints

Registered under the versioned prefix.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v2/health` | Liveness: server status and DB connectivity only (public) |
| GET | `/api/v2/health/details` | Admin only: uptime, version, memory, event loop delay, last migration, free disk space, last sales refresh and recognition state |
| GET | `/api/v2/health/ready` | Readiness: DB reachable and the recognition model loaded (or not configured) |

```json
// GET /api/v2/health  (503 {"status":"error","db":"disconnected"} when the DB ping fails)
{ "status": "ok", "db": "connected" }

// GET /api/v2/health/details  (admin; 401 without a token, 403 for other roles; 503 with the same body shape when the DB ping fails)
{
  "data": {
    "status": "ok",
    "db": "connected",
    "uptime_s": 11525,
    "version": "v2",
    "rss_mb": 212.5,
    "event_loop_delay": { "p50_ms": 10.4, "p99_ms": 14.1, "max_ms": 31.7 },
    "migration": "0014_plant_links",
    "data_free_mb": 20480,
    "sales_last_refresh": 1767225600000,
    "recognition": "ready"
  }
}

// GET /api/v2/health/ready  (503 {"ready":false} while the DB is down or the model is still loading)
{ "ready": true }
```

`event_loop_delay` is the event loop delay of the last completed 60 second window (sampled every 20 ms; before the first window ends, since start), so any poll rate sees the same recent worst case. `rss_mb` is the resident set size. `migration` is the name of the last applied migration. `data_free_mb` is the free space in MB of the volume that holds the database file. `sales_last_refresh` is the newest successful source refresh in epoch milliseconds. `recognition` is `loading` until the model load ends, then `ready`, `failed` (a model path is set but no model loaded) or `disabled` (no model path). Each of `event_loop_delay`, `migration`, `data_free_mb`, `sales_last_refresh` and `recognition` is `null` when it cannot be read, and `sales_last_refresh` is also `null` before any refresh succeeded. The recognition model loads after the port opens, so the server answers requests while `/health/ready` is still `503`; the Docker `HEALTHCHECK` targets `/health/ready`.

---

← [Authentication](./authentication.md) · **Next:** [Error Handling](./error-handling.md)
