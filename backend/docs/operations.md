# Operator runbook

Tasks for the person who runs a deployment. Setup and settings are in [Deployment](./deployment.md) and [Setup](./setup.md). Commands use the Docker stack first, then PM2 where the steps differ.

## Data map

| What | Docker | PM2 or plain Node | Back it up |
|------|--------|-------------------|------------|
| Database | `/data/plantcare.db`, plus `plantcare.db-wal` and `plantcare.db-shm` while the server runs (volume `plantcare_plantcare-data`) | `DB_PATH`, default `backend/data/plantcare.db` | Yes |
| Uploaded images | `/data/uploads/plant`, `/substrate` and `/component`: one original `.webp` per image and its `-160`, `-480` and `-1024` variants. The backend serves them on `/uploads` (nginx only proxies); private images need a signed URL | `NAS_PATH`, default `backend/uploads` | Yes, with the database |
| Pre-migration snapshots | `/data/plantcare.db.<timestamp>.after-<lastApplied>.bak`, next to the database; see [Automatic snapshot](#automatic-snapshot-before-migrations) | Next to `DB_PATH` | Not needed |
| Settings and secrets | `.env` next to `docker-compose.yml` | `backend/.env` | Yes, stored apart from the data |
| Log files | `/app/logs` (volume `plantcare_plantcare-logs`), empty while `LOG_TO_STDOUT=true`, the Docker default | `backend/logs` | No |
| Plant recognition model | `/app/models/dinov2-small-q8.onnx`, inside the image | `backend/models/` | No (`pnpm run model:fetch` downloads it again) |

The database also holds the sessions, the stored sales and the image embeddings. The SSE tickets and the caches live in process memory and are lost on every restart. A restart costs at most a retried stream. On stop, open streams end first and the process exits within 25 seconds; the compose file waits 30 seconds before Docker kills it (see [Deployment](./deployment.md#graceful-shutdown)).

`/data/uploads/sales` holds copies of shop photos. It needs no backup: the server downloads missing copies again after a source refresh.

The database and the uploads folder belong together. Always back up and restore both from the same moment.

## Backup

The database runs in WAL mode. Stop the backend before you copy it, so no write is half done and the WAL is merged into the main file.

Docker:

```bash
docker compose stop backend
docker run --rm -v plantcare_plantcare-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/plantcare-data-$(date +%F).tgz -C /data .
docker compose start backend
```

PM2:

```bash
pm2 stop plantcare-backend
tar czf plantcare-data-$(date +%F).tgz -C backend data uploads    # use your DB_PATH and NAS_PATH folders if you changed them
pm2 start plantcare-backend
```

Copy the archive to another machine. The stack has no scheduled backup and no off-site upload. Add your own schedule (cron) around these commands.

Verify every backup you rely on. Unpack it into an empty folder and check the database:

```bash
mkdir check && tar xzf plantcare-data-2026-12-06.tgz -C check
docker run --rm --user root -v "$PWD/check":/data plantcare-backend node -e "const D=require('better-sqlite3');const d=new D('/data/plantcare.db',{fileMustExist:true});console.log(d.pragma('integrity_check'),d.prepare('select count(*) n from plants').get())"
```

The expected output is `[ { integrity_check: 'ok' } ] { n: <your plant count> }`. `plantcare-backend` is the image that `docker compose build` created (list it with `docker images`; the name depends on the Compose project). Without Docker, run the same `node -e` command in `backend/` with the path of the unpacked file. Check also that `check/uploads` has files in the three folders.

## Restore

1. Stop the backend (`docker compose stop backend` or `pm2 stop plantcare-backend`).
2. Replace the data. Docker:

   ```bash
   docker run --rm -v plantcare_plantcare-data:/data -v "$PWD":/backup alpine \
     sh -c "rm -rf /data/* && tar xzf /backup/plantcare-data-2026-12-06.tgz -C /data"
   ```

   PM2: delete the old `data` and `uploads` folders and unpack the archive in their place. Delete a leftover `plantcare.db-wal` and `plantcare.db-shm` from the old data first: a stale WAL file must never be paired with a restored database file.
3. Run the integrity check from the Backup section against the restored file (in Docker, mount the volume `plantcare_plantcare-data` instead of the `check` folder).
4. Start the backend and check [health](#health).

The files in `/data/uploads` must be readable by the `node` user of the backend image (uid 1000). `chown -R 1000:1000 /data` in the alpine container fixes a restore that ran as root.

## Upgrade and rollback

Upgrade:

1. Make a verified backup (above). This step is not optional: migrations are forward only, and the backup is the only way back.
2. `git pull`, then `docker compose up -d --build` (PM2: `pnpm install`, then `pm2 reload plantcare-backend --update-env`).
3. Migrations run when the server starts, before it accepts requests. Under Docker the default `LOG_TO_STDOUT=true` sends `info` lines to the console, so look for `Applied migration` in `docker compose logs backend`. With `LOG_TO_STDOUT=false` the console shows only `warn` and above: read `/app/logs/combined.log` instead (`docker compose exec backend tail -n 50 /app/logs/combined.log`), or `logs/combined.log` for PM2.
4. Check [health](#health) and open the app.

If a migration fails, the server logs the cause and exits, and Docker restarts it in a loop. Stop it (`docker compose stop backend`), restore the backup, and return to the previous version (rollback below). Report the log lines.

Rollback:

1. Stop the backend.
2. Restore the backup that you took before the upgrade. No migration has a `down` step, and an older version can fail on a database that a newer version has migrated.
3. Return the code to the previous version (`git checkout <previous tag or commit>`), then `docker compose up -d --build` (PM2: `pnpm install`, `pm2 reload plantcare-backend --update-env`).

Notes on migrations:

- Migration `0002_purge_orphan_images` deletes image files first and then the image rows whose plant, substrate or component no longer exists. A database restored from a backup that predates `0002` runs it on its first start. Restore the uploads folder from the same backup, and expect the orphan files to go.
- Migration `0011_substrate_copy_on_use` gives every user who has plants on another user's public substrate a private copy of it (same name and mix, no photos) and moves those plants to the copy. It runs in one transaction and fails the start if any plant still points to another user's substrate. After it, deleting or editing a public substrate no longer affects other users' plants. Migration `0012_image_url_index` adds an index on `images.image_url`.
- Migrations `0001` to `0005` are not wrapped in a transaction, `0006` to `0011` are (`0012` is one statement). After a failed start of a database that predates `0005`, restore the backup before you try again.
- After an upgrade from a release without persisted sessions, every user signs in once. See [Upgrading to the performance release](./deployment.md#upgrading-to-the-performance-release).

## Automatic snapshot before migrations

When the server starts, the database file already holds tables and at least one migration is pending, the server first writes a consistent copy with `VACUUM INTO`. The copy sits next to the database file and is named `<db>.<timestamp>.after-<lastApplied>.bak`. `<timestamp>` is the UTC time (ISO format, with `:` and `.` replaced by `-`). `<lastApplied>` is the name of the last migration that the database had applied, or `none`. Example: `plantcare.db.2026-12-06T10-00-00-000Z.after-0010_watering_history_id_index.bak`. The server logs `Database snapshot written to <path>` at info level.

A new, empty database gets no snapshot. A failed snapshot is logged as a warning (`Database snapshot before migrating failed`) and never stops the start. Do not rely on it as your only backup: make a verified backup first.

Restore from a snapshot (backend stopped):

1. Pick the `.bak` file with the `after-` name that matches the state you want to return to. Check it with the integrity check from the Backup section.
2. Delete `plantcare.db`, `plantcare.db-wal` and `plantcare.db-shm`.
3. Copy the `.bak` file to `plantcare.db`. Fix the owner if needed (`chown 1000:1000` in Docker).
4. Return the code to the version that matches the snapshot, then start the backend.

The snapshot holds the database only. Restore the uploads folder from a backup of the same moment.

The server never deletes snapshots. Each upgrade with pending migrations adds one file of the size of the database. After the upgrade runs well, delete the old `.bak` files by hand (in Docker, `docker compose exec backend sh -c 'rm /data/plantcare.db.*.bak'` removes all of them).

## Secrets

| Secret | Where | What a change does |
|--------|-------|--------------------|
| `JWT_SECRET` | `.env` | Signs access tokens. After a restart, every access token fails its signature check. Clients ask for a new one with their refresh cookie, which stays valid, so users should not notice |
| `JWT_REFRESH_SECRET` | `.env` | Signs refresh tokens. After a restart, every refresh token is rejected and every user (guests too) signs in again. Rows in the `sessions` table stay until they expire |
| `OPENAI_API_KEY` | `.env` | Used for each care guide request. No effect on sessions. Restart to load the new key |
| User password | profile | A password change ends all sessions of that user |

In production the server refuses to start unless both JWT secrets have at least 32 characters and differ from each other. Generate them with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

To rotate: edit `.env`, then `docker compose up -d` (this recreates the backend container with the new values) or `pm2 reload plantcare-backend --update-env`. To end every session at once, change `JWT_REFRESH_SECRET`. Never commit `.env`, and never put a secret in an issue or a log.

## Health

| Probe | Request | `200` means | `503` means |
|-------|---------|-------------|-------------|
| Liveness | `GET /api/v2/health` | The server runs and the database answers. The body has `uptime_s`, `event_loop_delay` and `rss_mb` | The database is unreachable |
| Readiness | `GET /api/v2/health/ready` | `{ "ready": true }`: the database answers and the recognition model has loaded (or recognition is disabled) | The database is unreachable, or the model is still loading. The model loads after the port opens, so a fresh start is not ready for a short time |

The backend image runs the readiness probe as its Docker `HEALTHCHECK` (every 30 s, 20 s start period). The frontend container waits for the backend to be healthy. Check from outside with `curl -s http://localhost:8080/api/v2/health/ready`, or `docker compose ps` (look for `healthy`). Alert on `event_loop_delay.p99_ms` or `max_ms` of the liveness body if you scrape it. A model that failed to load is not reported as an error here, so check the log for the warning when recognition does not work.

## Maintenance commands in Docker

The production image holds only the compiled `dist/` and the production dependencies. `tsx` is a development dependency, so every `pnpm run` script that starts with `tsx` does not work in the container. The `scripts/` folder is not in the image either.

| Task | Command in the repository | In Docker |
|------|--------------------------|-----------|
| Apply migrations | none | Automatic at every start |
| Create image variants | `pnpm run images:backfill` | Set `IMAGE_BACKFILL_ON_START=true` in `.env`, run `docker compose up -d`, wait for the log to say it finished, set it back to `false` |
| Reclaim database space | `pnpm run db:vacuum` | Stop the backend, then run the command below, then start it |
| Import a MySQL dump | `pnpm run db:import -- dump.sql` | Not available. Run it in a source checkout into a new file, then copy the file into the data volume while the backend is stopped. It refuses a database that already has data |
| Download the recognition model | `pnpm run model:fetch` | Not needed, the model is in the image |
| Clean up orphan images, old sales, expired sessions | none | Automatic background jobs |

Vacuum in Docker, with the backend stopped:

```bash
docker compose run --rm --no-deps backend node -e "const D=require('better-sqlite3');const d=new D('/data/plantcare.db',{fileMustExist:true});d.exec('VACUUM');d.pragma('wal_checkpoint(TRUNCATE)');d.close()"
```

The volume needs free space as large as the database for the temporary copy.

---

← [Deployment](./deployment.md) · [Back to index](./index.md)
