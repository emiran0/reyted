# reyted

A movie journaling and rating platform. One backend, many clients. The web
frontend is the first, and it reaches the backend only through the public HTTP
API at `/api/v1`.

Start with the documents, not the code:

| Document | What it is |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Vocabulary, invariants, conventions. Read first |
| [`docs/SPEC.md`](docs/SPEC.md) | Product and technical specification |
| [`docs/API.md`](docs/API.md) | The endpoint contract |
| [`db/schema.sql`](db/schema.sql) | The data model (generated from the migrations) |

## Layout

```
apps/api/            Fastify service, the only thing that talks to Postgres
packages/contracts/  Zod schemas, error codes, and the rating boundary
db/migrations/       Hand-written SQL, applied in order, exactly once
db/schema.sql        Generated snapshot of the current model
scripts/             Repo tooling
```

`apps/web` (Next.js) arrives at build-order step 11. SPEC §15 says not to start
a frontend slice before its endpoints are stable and tested.

## Getting started

Requires Node ≥ 20.11 (`.nvmrc` pins 24), pnpm, and Docker.

```bash
corepack enable pnpm
pnpm install
cp .env.example .env
pnpm db:up          # Postgres 16 on localhost:54329
pnpm db:migrate
pnpm db:seed        # genres + a handful of films
pnpm dev            # http://localhost:3001/api/v1/health
```

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Run the API with reload |
| `pnpm typecheck` | TypeScript, strict, across the workspace |
| `pnpm test` | Contract unit tests + integration tests against real Postgres |
| `pnpm db:up` / `db:down` | Start / stop the Postgres container |
| `pnpm db:migrate` | Apply pending migrations |
| `pnpm db:reset` | Drop the schema and re-migrate (never in production) |
| `pnpm db:seed` | Seed genres and sample films |
| `pnpm db:dump-schema` | Regenerate `db/schema.sql` from the migrations |

## Migrations

`db/migrations/*.sql` is the source of truth for the data model. Files run once,
in filename order, in a transaction, and are checksummed. Editing an applied
migration is an error, so write a new one instead. `apps/api/src/db/schema.ts` is
a typed Drizzle mirror of that SQL, and a drift test fails if the two disagree.

## Testing

Integration tests run against a real Postgres, because the constraints *are* the
design and a mock cannot enforce them. `pnpm test` drops and recreates
`reyted_test` from the migrations before the suite, so `pnpm db:up` must be
running. Every invariant in `CLAUDE.md` has a test that tries to violate it and
asserts the failure.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB.
