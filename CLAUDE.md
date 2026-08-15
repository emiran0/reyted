# CLAUDE.md — reyted

Read `SPEC.md` before any non-trivial change. `API.md` is the endpoint contract. `schema.sql` is the data model. If a request conflicts with those documents, say so and ask rather than silently diverging.

No 'em-dash' use anywhere, including codebase, platform itself and git commit messages.

## What this is

A movie journaling and rating platform. Universal backend, web frontend is one client among future many. **The frontend may only reach the backend through the public HTTP API** — no direct DB access, no server-only data routes that bypass `/api/v1`. If something is awkward to do through the API, fix the API.

## Vocabulary — use these exact words in code, tables, routes, and UI

Film · Watched · **Record** (never "log", "entry", "diary") · **Reything** (a rating; UI label is "rating") · Watchlist · **Collection** (never "list") · **Spotlight** (never "favourites") · **Films** (library of watched) · **Archive** (library of Records) · Following/Followers (never "friends").

## Non-negotiable invariants

1. **A Record implies Watched.** DB constraint `records_imply_watched`. Never write a code path that assumes otherwise.
2. **Ratings are stored as integers 1–10 (half-stars). The API speaks decimals 0.5–5.0.** Convert in exactly one place at the API boundary. Never store or transmit floats for ratings.
3. **One Reything per user per film.** Global averages come from `user_films.rating_half`, never from `records.rating_half`. Rewatches must not double-vote.
4. **Films count is `count(user_films WHERE is_watched)`.** Rewatches never increase it.
5. **`user_films.rating_half` is a cache** of the most recent Record's rating, by `watched_on` then `created_at`. Recompute it on every Record create/update/delete, in the same transaction.
6. **No TMDB scores, ever.** `tmdb_popularity` exists solely as a cold-start ranking input and must never reach a response body or a template.
7. **Private profiles** expose username and avatar only. Their ratings still count toward global aggregates; their Records never appear in any listing, feed, or following-strip.
8. **Watchlist and Watched are mutually exclusive.** Marking watched clears the watchlist flag.
9. **Collections cap at 5 members including the owner.**
10. **`watched_on` is a plain DATE.** Never a timestamp, never timezone-converted. A watch date is a calendar fact.

## Conventions

- TypeScript strict. No `any` without a comment justifying it.
- Zod schemas live in `packages/contracts` and are the single source of truth: request validation, response types, and OpenAPI generation all derive from them. Don't hand-write duplicate types.
- Cursor pagination everywhere. No `OFFSET`.
- Errors: `{ error: { code, message, details } }` with codes from the enum in `contracts`. Never return a bare string.
- Timestamps ISO 8601 UTC. Dates `YYYY-MM-DD`.
- Denormalized counters are maintained in the service layer inside the mutating transaction, not by triggers. Every counter needs a reconciliation query in the nightly job.
- Soft-deleted rows (`deleted_at IS NOT NULL`) must be filtered in every query. Prefer a shared query helper over remembering.
- Every new list endpoint supports the shared sort/filter params in `API.md`.

## Testing expectations

- Every invariant above has a test that tries to violate it and asserts failure.
- The Record lifecycle (create → rewatch → edit → delete) has an integration test asserting `user_films` and `films` aggregates land correctly at each step.
- Auth flows are tested end to end, including refresh-token reuse detection.
- Use a real Postgres in tests (testcontainers or a scratch DB), not a mock. The constraints are the design.

## Things to push back on

- Any request to add TV shows, books, or non-film content. Scope is films.
- Any request for messaging or DMs. Explicitly out of scope.
- Adding a "rate without logging" path. Ratings come from Records only (SPEC §3.6).
- Threaded comments or comment likes. Flat, unlikeable, deliberately.
- Reaching for Redis, microservices, or a message broker before there's a measured problem.

## Current build order

See SPEC §15. Do not start frontend work on a slice until its endpoints are stable and tested.
