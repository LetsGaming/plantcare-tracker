# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [3.6.1] - 2026-12-26

No migration. Before you upgrade: the browser now enforces the content security policy. If you
serve the API from a different host than the app (`VITE_API_URL`), add that host to
`connect-src` and `img-src` in `frontend/security-headers.conf`.

### Added

- Shop photos are stored on your server and load from there. A photo that could not be fetched still loads from the shop.
- The species field says that species names are shared with all users and that obvious typos are corrected.

### Changed

- Species names are merged far more carefully: only for one missing, extra or swapped letter in a longer word. Two species that differ by a letter, such as "Hoya kerrii" and "Hoya keysii", stay apart.
- "Check now" for a shop answers at once and the screen updates when the check is done.
- The browser enforces the content security policy instead of only reporting.

### Fixed

- Dependencies with known vulnerabilities are updated.
- The watering interval no longer shifts across the change to summer time.
- Two replacements of the same photo at the same moment no longer leave a file behind.

## [3.6.0] - 2026-12-26

No migration and no upgrade steps.

### Added

- `LOW_MEMORY=true` for hosts with little RAM. Plant recognition is then off and shops that need a browser are skipped. The default is off.
- `docker-compose.pi-zero.yml` adds memory limits for a 512 MB host.

### Changed

- The code is reorganised: each feature has its own folder, and a new feature registers with one line. `docs/README.md` shows where to look. The app behaves and looks as before.
- The app loads less code at start. The reminder settings load when you first open them.

## [3.5.0] - 2026-12-22

Frontend only. No migration and no upgrade steps.

### Added

- The plant page names the substrate of the plant and links to it. A plant without a substrate says so.
- On the plant page, the components of the substrate are folded behind one line that names the largest shares. "Show 4 components" opens the full list.
- In the watering round, the option to change the fertilizer for one plant has a label next to its icon.

### Changed

- German: the "Zutaten" tab is called "Komponenten", like its page and its forms. The substrate list is titled "Substrate".
- Your plant list leaves out the total count while the two groups show their own counts. The total returns when you search.
- Sales: the time of the last update sits below the count, "Mark all seen" stays on the same line, and the sort control looks like the other fields.
- The button that adds a photo shows a camera and is called "Add photo".
- A plant without photos shows a short note with the upload button, not a second illustration.
- The tabs for substrates and components have their own icons: a pot filled with mix and three pebbles.
- The lists show four cards per row on a 1280 px wide screen. Before, they showed three.
- The watering round is narrower on wide screens, so the options of a plant sit next to its name.
- The header of a plant, substrate, component or sale no longer has the small hole next to the name. The cards in the lists keep it.
- A component page shows its fineness in the header.
- The sign-in page is titled "Sign in".
- The button that scrolls back to the top sits in the middle of the screen, between the two columns of cards.
- On a phone, the "Check now" button of a shop in the admin overview sits below the text.

### Fixed

- On a phone, the substrate mix showed a pie chart and a bar at once. A phone now shows the bar, a larger screen shows the pie chart.
- The "Undo" button in notices is no longer in capitals.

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
