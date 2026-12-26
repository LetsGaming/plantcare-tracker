# Database

The backend uses SQLite through `better-sqlite3` (WAL mode, foreign keys on) and Kysely for typed
queries. The file lives at `DB_PATH` (default `./data/plantcare.db`). Timestamps in the older tables (users, plants, substrates, images, watering records) are integer Unix epoch
seconds; the sales and session tables store epoch **milliseconds**. The API converts seconds to milliseconds at the DTO edge, but cursors keep the stored value. The schema is owned by versioned migrations in `src/core/database/migrations/`; the table
types Kysely checks queries against are in `src/core/database/schema.ts`.

```
roles ──── users ──┬── substrates ── substrate_components ── components ── fineness_levels
                   │
                   └── plants ──┬── watering_records ── fertilizer_types
                                └── species

images   (entity_type + entity_id points at a plant, substrate or component)
scrape_source_health
sales_items ── sales_price_points       sales_source_state
sessions (users)
```

## Migrations

Every `NNNN_name.ts` file in `migrations/` is a migration. They are applied in name order at startup by
`initDatabase()`, so adding one needs no registration. Kysely records applied names in its `kysely_migration` table, so each runs once.

| Migration | What it does |
|-----------|--------------|
| `0001_baseline` | Creates every table and index and seeds the lookup rows. Every statement is idempotent, so a database that predates migrations simply records it |
| `0002_purge_orphan_images` | Deletes image rows (and their files) whose plant, substrate or component no longer exists |
| `0003_relative_image_paths` | Stores image urls as origin-free paths (`/uploads/plant/a.webp`) and normalises Windows separators |
| `0004_source_health_issues` | Adds `scrape_source_health.issues`, a JSON array of the field-level problems of the latest scrape |
| `0005_image_embeddings` | Creates `image_embeddings` for plant recognition |
| `0006_list_indexes` | Replaces the list indexes with the keyset-paging set, including the partial indexes for public rows (see Indexes) |
| `0007_image_variants` | Adds `images.width`, `height`, `placeholder` and `variants` |
| `0008_sales` | Creates `sales_items`, `sales_price_points` and `sales_source_state` |
| `0009_sessions` | Creates `sessions` |
| `0010_watering_history_id_index` | Rebuilds `idx_watering_history` as `plant_id, date DESC, id DESC` |
| `0011_substrate_copy_on_use` | Adds `substrates.source_substrate_id` and `idx_substrates_user_source`. Gives every user with plants on another user's substrate a private copy (same name and mix, no photos) and repoints those plants. Fails when a cross-owner link remains |
| `0012_image_url_index` | Creates `idx_images_url` on `images(image_url)`, used to find the owner of an uploaded file |
| `0013_name_search_index` | Creates the trigram search indexes `plants_fts`, `species_fts`, `substrates_fts` and `components_fts` with their triggers, fills them from the existing rows and creates `idx_plants_species` |
| `0014_plant_links` | Creates `plant_links` (plant link search results, kept 7 days) and removes one search health row whose key changed |

Add a schema change as a new numbered file; never edit an applied migration. Keep `schema.ts` in step.
Every migration has a `down` step for Kysely's `Migrator`; the server only ever migrates up. Stepping down drops what the
step added, including the rows in dropped tables and columns. Three steps cannot restore data: `0002` (purged rows and
files) and `0003` (old image urls) do nothing, and `0011` removes the source link but keeps the private copies. A real
rollback therefore still restores the backup taken before the upgrade. Take a copy of the database and the uploads
folder before deploying a release that adds a data migration (0002 deletes rows and files, 0011 copies substrates). The server also writes a `.bak` snapshot of the database before it applies pending migrations, see [Operations](./operations.md#automatic-snapshot-before-migrations).

## Tables

### `roles`
Lookup: `admin` (1), `user` (2), `guest` (3). Names are case-insensitive and unique.

### `users`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | Autoincrement |
| `username` | TEXT | Unique, case-insensitive |
| `password` | TEXT | scrypt hash; older bcrypt hashes are replaced on the next login |
| `role_id` | INTEGER FK → `roles.id` | Default 3 |
| `created_at` | INTEGER | Epoch seconds |

The baseline seeds a `guest` user (id 0 on a fresh database). The guest row is never edited or deleted
through the API. Databases imported from an older installation may hold the guest under another id; user id
`0` is a valid identity everywhere in the code.

### `species`
`id`, `name` (unique, case-insensitive). Plant species are normalised here; creating a plant reuses an existing
species when the name matches ignoring case or is within a small edit distance (`SpeciesResolver`).

### `fineness_levels`, `fertilizer_types`
Seeded lookups: `coarse`, `medium`, `fine` and `organic`, `synthetic`.

### `components`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `name` | TEXT | |
| `fineness_id` | INTEGER FK → `fineness_levels.id` | |

### `substrates`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `name` | TEXT | |
| `user_id` | INTEGER FK → `users.id` | Owner |
| `is_public` | INTEGER | 0 or 1 |
| `source_substrate_id` | INTEGER FK → `substrates.id` | `ON DELETE SET NULL`. For a private copy made when another user's plant used a public substrate, the original; otherwise `NULL` |
| `created_at` | INTEGER | Epoch seconds |

### `substrate_components`
Composition of a substrate: `substrate_id`, `component_id` (composite PK, both `ON DELETE CASCADE`) and `parts`
(REAL, rounded to two decimals). Declared `WITHOUT ROWID`.

### `plants`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `name` | TEXT | |
| `species_id` | INTEGER FK → `species.id` | `ON DELETE SET NULL` |
| `substrate_id` | INTEGER FK → `substrates.id` | `ON DELETE SET NULL` |
| `user_id` | INTEGER FK → `users.id` | `ON DELETE CASCADE` |
| `is_public` | INTEGER | 0 or 1 |
| `created_at` | INTEGER | Epoch seconds |

### `images`

One table for every entity type.

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `image_url` | TEXT | Origin-free path such as `/uploads/plant/a-1f3c.webp`; responses add the origin |
| `entity_type` | TEXT | `plant`, `substrate` or `component` |
| `entity_id` | INTEGER | Id of the owning entity; no foreign key |
| `upload_date` | INTEGER | EXIF capture time, else upload time (seconds) |
| `width`, `height` | INTEGER | Pixel size of the 1024 px file; null before variants existed |
| `placeholder` | TEXT | Dominant colour `#rrggbb`; null before variants existed |
| `variants` | INTEGER | `1`: the `-160` and `-480` files exist (only for `.webp` urls); `0`: not generated yet (the backfill selects these); `-1`: file missing or not a webp, skipped by the backfill |

Because there is no foreign key, deleting a plant, substrate or component calls the images module's
`EntityImageCleanup`, which removes the rows and files. Reads order images by `upload_date`, then `id`.

### `image_embeddings`

One row per embedded plant photo.

| Column | Type | Notes |
|--------|------|-------|
| `image_id` | INTEGER PK FK → `images.id` | `ON DELETE CASCADE` |
| `model` | TEXT | Embedder id; rows of another model are ignored and re-embedded |
| `vector` | BLOB | L2-normalised float32 vector |

Written when a plant photo is stored (upload, replacement or a kept recognition snapshot) and by a
backfill at startup that also removes rows whose image is gone.

### `watering_records`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | |
| `plant_id` | INTEGER FK → `plants.id` | `ON DELETE CASCADE` |
| `date` | INTEGER | Epoch seconds |
| `used_fertilizer` | INTEGER | 0 or 1 |
| `fertilizer_type_id` | INTEGER FK → `fertilizer_types.id` | Nullable |

### `sales_items`, `sales_price_points`, `sales_source_state`

The stored result of the background sales refresher (epoch milliseconds).

| Table | Columns |
|-------|---------|
| `sales_items` | `sale_id` (TEXT PK, hash of seller and normalized url), `source_key`, `seller`, `name`, `link`, `image_url`, `old_price`, `new_price`, `discount_pct`, `first_seen_at`, `last_seen_at`, `scraped_at`, `active` (0 or 1) |
| `sales_price_points` | `sale_id` (FK, `ON DELETE CASCADE`), `observed_at`, `price`; PK `(sale_id, observed_at)`, `WITHOUT ROWID`; one row per price change, the newest `SALES_PRICE_POINTS_MAX` kept |
| `sales_source_state` | `source_key` PK, `last_attempt_at`, `last_success_at`, `consecutive_failures`, `next_due_at` |

Indexes: `idx_sales_active_first_seen` (`first_seen_at DESC, sale_id DESC` where `active = 1`, the replay order), `idx_sales_source` (`source_key, active`) and `idx_sales_inactive_seen` (`last_seen_at` where `active = 0`, retention). Inactive items are removed after `SALES_RETENTION_DAYS`.

### `sessions`

| Column | Type | Notes |
|--------|------|-------|
| `sid` | TEXT PK | Random id shared by the access and refresh token of one login |
| `user_id` | INTEGER FK → `users.id` | `ON DELETE CASCADE` |
| `expires_at` | INTEGER | Epoch milliseconds |
| `created_at` | INTEGER | Epoch milliseconds; the oldest sessions beyond the per-user limit are evicted |

Swept periodically by the maintenance scheduler. See [Authentication](./authentication.md).

### `scrape_source_health`
One row per scrape source (`source_key` PK) with `kind` (`sales` or `search`), `status`, the active strategy,
item count, failure counters and timestamps (ISO strings). `issues` is a JSON array of `{ code, affected, total }`
for the latest run only (default `'[]'`), unlike `last_error`, which survives a recovery. Written by `SourceHealthTracker`, read by the admin
endpoints.

## Indexes

| Index | Table | Columns |
|-------|-------|---------|
| `idx_images_lookup` | `images` | `entity_type, entity_id, upload_date, id`; newest image of an entity without sorting |
| `idx_images_url` | `images` | `image_url`; finds the entity of an uploaded file when it is requested |
| `idx_plants_user_created` | `plants` | `user_id, created_at DESC, id DESC`; own plants, newest first, keyset paging |
| `idx_plants_user_name` | `plants` | `user_id, name COLLATE NOCASE, id`; own plants by name |
| `idx_plants_public_created` | `plants` | `created_at DESC, id DESC` where `is_public = 1`; public plants, newest first |
| `idx_plants_public_name` | `plants` | `name COLLATE NOCASE, id` where `is_public = 1`; public plants by name |
| `idx_plants_species` | `plants` | `species_id` where `species_id IS NOT NULL`; own plants found by species name |
| `idx_plants_substrate` | `plants` | `substrate_id` where `substrate_id IS NOT NULL`; plants using a substrate |
| `idx_substrates_user_created` | `substrates` | `user_id, created_at DESC, id DESC`; own substrates, newest first |
| `idx_substrates_user_name` | `substrates` | `user_id, name COLLATE NOCASE, id`; own substrates by name |
| `idx_substrates_public_created` | `substrates` | `created_at DESC, id DESC` where `is_public = 1`; public substrates, newest first |
| `idx_substrates_public_name` | `substrates` | `name COLLATE NOCASE, id` where `is_public = 1`; public substrates by name |
| `idx_substrates_user_source` | `substrates` | `user_id, source_substrate_id`; finds the copy a user owns of a public substrate |
| `idx_substrate_components_component` | `substrate_components` | `component_id`; substrates using a component |
| `idx_components_name` | `components` | `name COLLATE NOCASE, id`; components by name |
| `idx_watering_history` | `watering_records` | `plant_id, date DESC, id DESC`; history keyset paging and MAX/MIN date per plant without a sort |

## Name search

The `q` filter of the plant, substrate and component lists is a case-insensitive contains search (`LIKE`, which folds
ASCII letters only). From three characters on, an FTS5 trigram table per searched name narrows the rows first and `LIKE`
still decides, so the results do not depend on the index. Shorter queries use `LIKE` alone. Triggers keep the indexes
current. A migration that rebuilds one of these tables must create its triggers again, and a bulk `INSERT OR REPLACE`
must be followed by `INSERT INTO <name>_fts (<name>_fts) VALUES ('rebuild')`.

A term that matches a large share of a very large table is slower with the index than without it (tens of
milliseconds at 100,000 rows); rare terms are much faster.

## Reading related rows

Repositories fetch an entity with its related rows in one JOIN and collapse the rows in `groupRows()`
(a `Map` keyed by entity id), so listing 50 plants is one query, not 101:

```sql
SELECT p.id, p.name, species.name, s.id, s.name, img.id, img.image_url, img.upload_date
FROM plants p
LEFT JOIN species ON p.species_id = species.id
LEFT JOIN substrates s ON p.substrate_id = s.id
LEFT JOIN images img ON img.entity_type = 'plant' AND img.entity_id = p.id
```

## Transactions

Multi-statement writes use `db.transaction().execute(trx => ...)`: adding or replacing substrate components,
deleting all images of an entity, and creating or updating a plant together with its species. Inside a
transaction always use `trx`, never the root instance (the single connection would wait on itself).

## Importing a MySQL dump

`pnpm run db:import -- path/to/dump.sql` builds a fresh database through the migrations and copies the dump's
rows into it (dump rows replace the seeded roles, guest user and lookups). It refuses a database that already
holds users and needs the dev dependencies (`tsx`).

---

← [Setup](./setup.md) · **Next:** [Authentication](./authentication.md)
