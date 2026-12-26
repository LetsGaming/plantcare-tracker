# Documentation

Start here. The documentation lives next to the code it describes.

| Area | Entry point | Covers |
|------|-------------|--------|
| Backend | [backend/docs/index.md](../backend/docs/index.md) | Setup, architecture, authentication, database and migrations, API reference, error handling, testing, deployment, roadmap |
| Frontend | [frontend/docs/index.md](../frontend/docs/index.md) | Architecture, design system, stores, API reference, testing |

Project level context:

- [PRODUCT.md](../PRODUCT.md): who the app is for, what it does, product principles
- [DESIGN.md](../DESIGN.md): the visual system
- [Docker deployment](../backend/docs/deployment.md#docker): `docker compose up -d --build`
- [GLOSSARY.md](./GLOSSARY.md): project terms that are easy to misread
- [CHANGELOG.md](../CHANGELOG.md): released versions
- [Audits](./audits/): full code audit reports
- [Operator runbook](../backend/docs/operations.md): backup, restore, upgrade, rollback, secrets
- [development.md](development.md): local development stack with mock data, gates, conventions
- [readme.md](../readme.md): overview and quick start

## Where the code for a feature lives

A feature has one folder on each side. Start the local stack as described in
[development.md](development.md), reproduce the problem, then open the folder of that feature.

| You see the problem in | Look in |
|------------------------|---------|
| A screen, a form, a list, a text | `frontend/src/features/<feature>/`: `views` are the pages, `components` their parts, `stores` hold the data and call the API, `locales` hold the texts |
| Something every screen shares (buttons, form fields, list and detail layout, colours, the request helper) | `frontend/src/shared/` |
| The tab bar, the side menu, routing, sign-in redirects | `frontend/src/router/`, `frontend/src/views/TabsPage.vue`, `frontend/src/components/SideMenu.vue` |
| An API answer (wrong data, wrong status code) | `backend/src/modules/<module>/`: `presentation` reads the request, `application` holds the rules, `infrastructure` holds the SQL and outside services |
| Login, rate limits, logging, error format, paging | `backend/src/core/` |

The features are `plants`, `watering`, `substrates`, `components`, `sales`, `admin` and
`account`. Frontend tests are in `frontend/src/tests`, backend tests in `backend/tests`, both
named after what they test. The backend log of a local session is in `logs/agent-<id>/`.

## Adding a feature

A new feature is new files plus the registration lines below. It does not change the code of
another feature.

Backend, for a module called `notes`:

1. Create `backend/src/modules/notes/` with the same folders as `modules/components`, the
   smallest module, and a `module.ts` that gives the URL prefix and the routes.
2. Add one line to `backend/src/modules/index.ts`: `() => import('./notes/module'),`.
3. For a new table, add a migration file to `backend/src/core/database/migrations/`. The
   server runs the files of that folder in name order. Add the table type to
   `backend/src/core/database/schema.ts`.
4. Add `scripts/dev/seed/steps/NN-notes.mjs` so every local session has data for it. The
   steps run in file name order.

Frontend:

1. Create `frontend/src/features/notes/` with an `index.ts` manifest. It lists the routes
   and, for a tab, the label, the icons and the position (`nav.order`).
   `features/sales/index.ts` is a complete example.
2. Add one line to `frontend/src/features/index.ts`:
   `export { default as notes } from "./notes";`.
3. Put the texts in `features/notes/locales/en.ts` and `de.ts`. `pnpm run check-keys` fails
   when the two files differ.

Building blocks a new screen can reuse, all in `frontend/src/shared`:
`components/formcomponent/FormComponent.vue` for forms, `components/ui/StateBlock.vue` for
loading, empty and error states, `components/overview/` for list screens, and `utils/apiUtils.ts`
for requests (it returns the `data` field of the answer).

Write one test per side. `backend/tests/contract` shows how to drive the API and
`frontend/src/tests` how to mount a view.

Run the gates listed in [development.md](development.md) before you commit.
