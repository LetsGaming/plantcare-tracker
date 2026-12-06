# Overview

The Plantcare Tracker Backend is a Node.js/Fastify REST API built with clean architecture principles (domain, application, infrastructure, presentation).

## At a Glance

```
app.ts     →  /api/v2/auth
           →  /api/v2/plants
           →  /api/v2/watering
           →  /api/v2/substrates
           →  /api/v2/components
           →  /api/v2/images
           →  /api/v2/recognition
           →  /api/v2/sales       (SSE)
           →  /api/v2/more-info   (SSE)
```

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js ≥ 22 |
| Framework | Fastify 5 |
| Language | TypeScript 6 (strict) |
| Database | SQLite via `better-sqlite3` (WAL mode), Kysely queries and migrations |
| Validation | Zod |
| Auth | JWT (`jsonwebtoken`), bcrypt |
| Image processing | Sharp, exif-parser |
| Web scraping | Playwright (Chromium), Axios, node-html-parser |
| AI | OpenAI GPT-4o-mini |
| Logging | Winston |
| Caching | node-cache |
| Testing | Vitest, Fastify `inject` |

## Project Structure

```
backend/
├── server.ts                  # Entry point, composition root
├── tsconfig.json              # TypeScript config
├── vitest.config.ts           # Test runner config
│
├── src/
│   ├── core/                  # Shared infrastructure (no business logic)
│   │   ├── cache/             # CacheService interface + NodeCacheAdapter
│   │   ├── database/          # SQLite connection, Kysely schema types, migrations/
│   │   ├── errors/            # AppError hierarchy (400–500)
│   │   ├── logging/           # Winston logger + AsyncLocalStorage
│   │   ├── middleware/        # auth, errorHandler, requestId
│   │   └── utils/             # formatToDBDate, ensureArray, filterDuplicatesById
│   │
│   ├── modules/
│   │   ├── auth/              # JWT auth, sessions, tickets
│   │   ├── plants/            # Plant CRUD
│   │   ├── watering/          # Watering records
│   │   ├── substrate/         # Substrate management
│   │   ├── components/        # Substrate components (admin-only mutations)
│   │   ├── images/            # Upload, serve, delete via Sharp pipeline
│   │   ├── recognition/       # Plant recognition (ONNX embeddings, snap to log)
│   │   ├── sales/             # Sale scrapers, background refresher, SSE stream
│   │   └── moreInfo/          # OpenAI plant care guide + link search (SSE)
│   │
│   └── types/
│       └── exif-parser.d.ts   # Type declaration for exif-parser
│
├── docs/                      # ← You are here
│
└── tests/
    ├── contract/              # The app over HTTP against a real SQLite file
    ├── fixtures/
    └── helpers/
```

---

**Next:** [Architecture](./architecture.md) — how the layers fit together and why
