# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [3.4.0] - 2026-12-21

Frontend only. No migration and no upgrade steps.

### Added

- The "Watering round" button in your plant list shows how many plants need water. It turns quiet when none does.
- Your plant list has two headed groups with their counts: plants that need water (due, overdue or never watered) and plants that are fine. With only one of the two, the list looks as before.

## [3.3.1] - 2026-12-20

Frontend only. No migration and no upgrade steps.

### Fixed

- The Sales filter sheet fits on a phone screen. Before, the checkboxes and the upper price field were cut off.
- When refreshing a list fails, a notice stays above the list until a refresh works. Before, only a short message appeared.
- Opening a bookmark or a pasted link while the app shows a detail page no longer freezes the app.
- The side menu shows a clear focus ring for keyboard users.
- The profile shows the role in the chosen language.
- The page for an unknown address has a heading for screen readers.
- Long labels and headings wrap at sensible places.

### Changed

- Keyboard users can skip the menu with "Skip to content".
- Labels in the tab bar are at least 11 px.
- In the list of substrates that use a component, your private copy of a public substrate is marked "Private".
- The price history of a sale explains that it builds up over the next updates.

## [3.3.0] - 2026-12-09

### Before you upgrade

- Back up the database and the uploads folder.
- Production refuses to start if `JWT_SECRET` or `JWT_REFRESH_SECRET` is shorter than 32 characters, or if both are equal.
- The first start runs migrations 0011 and 0012. The server writes a database snapshot next to the database file before it runs them.

### Changed

- Changing or deleting your account asks for the current password. `PATCH` and `DELETE /auth/me` require `currentPassword`.
- Photos of private plants and substrates load only through signed links. The backend serves `/uploads`, and nginx proxies it.
- A plant that uses another user's public substrate gets its own private copy.
- Guests cannot use the care guide.
- At most 30 photos per plant, substrate or component.
- The public `/health` returns only `status` and `db`. Admins read the rest from `/health/details`.
- Docker logs show info lines by default (`LOG_TO_STDOUT=true`).
- The refresh login lifetime follows `JWT_REFRESH_EXPIRATION`.

### Added

- The plant page shows when a plant was last fertilized.
- Deleting a component shows how many substrate mixes it affects.
- A Content-Security-Policy in report-only mode and further security headers.
- An operator runbook in `backend/docs/operations.md`.

### Fixed

- A failed logout no longer signs you back in, and logout applies to every open tab.
- A short server outage no longer signs you out, and a timed-out save no longer creates duplicates.
- One user's cached lists no longer reach the next user of the same browser.
- Error causes now appear in the logs.
- Sales: a bad item or a blocked page no longer stops or empties a shop.
- Upload and login limits are stricter.

## [3.2.0] - 2026-12-04

First GitHub release. The version is the one of the frontend package.

### Added

- Plant logbook with photos, watering status, one-tap watering and a watering round.
- Substrate mixing from components.
- Plant sales from several shops, with sorting and filtering.
- Streamed AI care guides (optional, needs an OpenAI API key).
- Read-only guest mode for public plants.
- Installable PWA in German and English.
- Fastify and SQLite backend, Docker deployment and a migration script from PM2 installations.
