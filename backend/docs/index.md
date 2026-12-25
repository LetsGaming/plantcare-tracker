# Plantcare Tracker: Backend

> REST API built with Node.js, Fastify, and TypeScript following Clean Architecture principles.

---

## Quick Start

```bash
# Install
pnpm install

# Configure
# .env is created automatically on the first dev or start, with generated JWT secrets

# Database
# Migrations are applied automatically on first start

# Develop
pnpm run dev             # hot reload via tsx

# Test
pnpm run test

# Build & run
pnpm run build && pnpm run start
```

---

## Documentation

### Getting Started
| | |
|--|--|
| [Overview](./overview.md) | What the backend does, tech stack, project layout |
| [Setup](./setup.md) | Installation, all environment variables, pnpm scripts |

### Core Concepts
| | |
|--|--|
| [Architecture](./architecture.md) | Clean Architecture layers, dependency injection, core modules, Sales & MoreInfo internals |
| [Authentication](./authentication.md) | JWT flow, session store, guest access, SSE tickets, middleware reference |
| [Error Handling](./error-handling.md) | AppError hierarchy, global handler, adding new error types |

### Reference
| | |
|--|--|
| [API Reference](./api-reference.md) | All endpoints, request/response shapes, SSE event formats |
| [Database](./database.md) | Schema, migrations, indexes, transactions |

### Operations
| | |
|--|--|
| [Testing](./testing.md) | Running tests, coverage, writing unit and integration tests |
| [Deployment](./deployment.md) | Production build, PM2, nginx, health checks, logging |
| [Operator runbook](./operations.md) | Data map, backup and restore, upgrade and rollback, secrets, health, maintenance commands in Docker |
| [Roadmap](./roadmap.md) | Known limitations, planned improvements |

---

## Base URL & Response Format

```
/api/v2
```

```json
// Success
{ "data": { ... } }

// Error
{ "error": { "type": "NotFoundError", "message": "Plant not found", "statusCode": 404 } }
```

## Module Overview

| Route prefix | Module | Description |
|---|---|---|
| `/api/v2/auth` | auth | Register, login, JWT refresh, profile management |
| `/api/v2/plants` | plants | Plant CRUD (public feed + private collection) |
| `/api/v2/watering` | watering | Watering records with fertilizer tracking |
| `/api/v2/substrates` | substrate | Substrate recipes with component composition |
| `/api/v2/components` | components | Substrate components, admin-managed |
| `/api/v2/images` | images | Upload, serve, delete via Sharp pipeline |
| `/api/v2/recognition` | recognition | Match a photo against the caller's plants |
| `/api/v2/sales` | sales | Live SSE stream of plant sale prices (14 sources) |
| `/api/v2/more-info` | moreInfo | SSE stream: OpenAI care guide + 7 reference links |
| `/api/v2/health`, `/api/v2/health/ready` | none | Liveness and readiness probes |
