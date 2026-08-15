# reyted — Product & Technical Specification

**Version:** 0.1 (pre-build foundation)
**Status:** Decisions locked unless listed under "Open Questions"

---

## 1. Product summary

reyted is a minimalist movie journaling and rating platform. Users mark films as watched, write dated diary entries with ratings and reviews, curate collections, and follow other users. Film metadata comes from TMDB; **all ratings and scores on the platform are reyted-native — TMDB scores are never displayed or stored for display.**

Architecture: one backend, many clients. The web frontend is the first client and consumes only the public HTTP API. No client-privileged endpoints, no server-rendered data fetching that bypasses the API. Future mobile apps use the identical API surface.

---

## 2. Glossary (locked — use these exact words in code, DB, API, and UI)

| Term | Meaning | Never call it |
|---|---|---|
| **Film** | A movie entity, sourced from TMDB | Movie, title |
| **Watched** | Boolean state: user has seen this film | Seen, viewed |
| **Record** | A dated diary entry: date + optional rating + optional review | Log, entry, diary |
| **Reything** | A rating, 0.5–5.0 in 0.5 increments. UI label is "rating"; brand name is "Reything" | Score, stars (in code) |
| **Watchlist** | Films the user intends to watch | Queue, saved |
| **Collection** | A user-curated, optionally collaborative list of films | List |
| **Spotlight** | 0–5 films pinned to a profile | Favourites, top 5 |
| **Films** | Library view: every film the user has marked Watched (one row per film) | Watched list |
| **Archive** | Library view: every Record, including rewatches (many rows per film) | Diary, history |
| **Following / Followers** | Asymmetric social graph, no approval required | Friends |

**British/American spelling:** use `favourite`-free vocabulary entirely (see Spotlight). For everything else use American spelling in code (`color`, `canceled`) for ecosystem consistency.

---

## 3. Core state model

This is the single most important section. Two layers:

### Layer 1 — `user_films` (one row per user per film)
The canonical, current state of a user's relationship to a film.

- `is_watched` — boolean
- `rating_half` — the user's *current* Reything (nullable)
- `in_watchlist` — boolean
- `record_count` — how many Records exist
- `first_watched_at`, `last_recorded_on`

### Layer 2 — `records` (many rows per user per film)
Immutable-ish diary entries. Each has its own `watched_on` date, its own `rating_half`, its own `review_text`.

### Rules

1. Creating a Record **always** sets `user_films.is_watched = true`. A Record without Watched is impossible (enforced by DB constraint).
2. Marking Watched **does not** create a Record. It only flips the boolean. Such a film appears in **Films** but not in **Archive**.
3. A film appears **exactly once** in Films regardless of how many Records exist. Films count = `count(user_films where is_watched)`.
4. A rewatch is a new Record with `is_rewatch = true`. It adds a row to Archive and **does not** change the Films count.
5. `user_films.rating_half` is a denormalized cache of **the most recent Record's rating** (by `watched_on`, tie-broken by `created_at`). It is recomputed on Record create/update/delete. This is the value used for global Reything aggregation — **one vote per user per film**, so a user with five Records for one film contributes one rating.
6. Rating is only ever set through a Record. There is no standalone "rate without logging" action. (Deliberate simplification vs. Letterboxd.)
7. Un-marking Watched is blocked while Records exist. UI must say: delete the Records first.
8. Adding a Record or marking Watched removes the film from the Watchlist automatically.

---

## 4. Accounts & authentication

### Registration
Required: `username`, `email`, `password`. Nothing else.

- Username: 3–20 chars, `[a-z0-9_]`, case-insensitive unique, immutable for 30 days after change (rate-limited to prevent squatting churn).
- Email: verified via emailed token. Unverified accounts can browse and use the app but **cannot** post public content (Records with reviews, comments, collections) until verified. Prevents spam without a hostile first-run.
- Password: min 10 chars, checked against a breached-password list (k-anonymity API or local bloom filter). Hashed with Argon2id.

### Sessions
- Access token: JWT, 15 min, sent as `Authorization: Bearer`.
- Refresh token: opaque, 30 days, rotating, stored hashed in `sessions`, HttpOnly + Secure + SameSite=Lax cookie for web.
- Reuse detection: if a rotated refresh token is replayed, revoke the whole session family.
- Logout revokes the session row. "Log out everywhere" revokes all rows for the user.

### Password reset
Single-use token, 1 hour TTL, hashed at rest, invalidates all sessions on use. Response is always identical whether or not the email exists.

### Account deletion
Two-stage. `DELETE /me` sets `deleted_at`, immediately hides the profile and all content, and starts a **30-day grace period** during which logging back in cancels it. After 30 days a job hard-deletes personal data (email, password hash, avatar, banner, bio, Records, comments) and anonymizes remaining rows. Username is released back to the pool at hard-delete, not before.

### Onboarding
After first login, a dismissible setup modal invites: avatar, banner, display name, bio, pronouns, Spotlight picks. All skippable. `onboarding_completed_at` tracks dismissal so it isn't shown again; a "finish setting up your profile" nudge stays in settings.

---

## 5. The Reyt Panel (poster hover & quick actions)

Every film poster anywhere in the product behaves identically.

**Hover state:** the film's title appears as an overlay caption. **No rating is shown on hover.** A single circular action button appears on the poster.

**Click the action button →** a popover opens anchored to the poster, in one of two sizes:

### Compact mode (default, ~320×200)
Four actions, each a toggle with immediate optimistic feedback (icon fill + color change, no dialog):
1. **Watchlist** — toggles `in_watchlist`
2. **Watched** — toggles `is_watched`
3. **Record** — expands the panel (see below)
4. **Add to Collection** — expands the panel

Watchlist and Watched resolve in-place. The button reflects state and the panel stays compact.

### Expanded mode (~420×480)
Triggered by Record or Add to Collection.

- **Record:** date field prefilled with today, Reything selector (0.5–5.0, half-step, keyboard and touch accessible), review textarea, "contains spoilers" checkbox, "this is a rewatch" checkbox (auto-checked and disabled-on if `record_count > 0`), Save.
- **Add to Collection:** searchable list of collections the user owns or collaborates on, each with a checkbox showing current membership; inline "＋ New collection" row that creates and adds in one step.

**Requirements:**
- Panel state derives from a single `GET /films/{id}/me` payload, prefetched on hover after 200ms so opening feels instant.
- All mutations are optimistic with rollback on failure.
- Full keyboard operation: the action button is focusable, panel traps focus, Escape closes.
- The same component is reused on the film page's primary action bar — same logic, different layout.

---

## 6. Film page

Route: `/film/{slug}` where slug is `{tmdb-id}-{title-year}`.

**Above the fold**
- Backdrop (blurred, low-contrast), poster, title, year, runtime, director, short overview.
- Primary action bar — the Reyt Panel's full set, always expanded: Watched toggle, Watchlist toggle, Reything selector (inline, writes a Record dated today if none exists), Record button, Add to Collection, Share.
- **Global Reything**: average to one decimal + a distribution histogram (10 bars, 0.5→5.0) + total count of Reythings.
- **From your following**: horizontal strip of avatars of followed users who have rated this film, each with their Reything. Empty state if none.

**Stats row**
Watched by *n* · Recorded *n* times · Spotlighted by *n* · In *n* Collections.
All counts exclude private profiles from *listings* but include them in *aggregates*.

**Cast & crew**
Director(s) prominent, then top-billed cast (12, expandable), each linking to a person page (v1.1 — for v1, non-linked or link to a filtered film index).

**Reviews**
1. Reviews from people you follow (newest first).
2. Popular reviews (ranked by like count with time decay).
Each review card: author avatar/username, Reything, watched date, rewatch badge, spoiler mask if flagged, review body (truncated with expand), like count, comment count.

**Similar films**
Horizontal poster strip. Source: TMDB `/similar` + `/recommendations`, cached locally, filtered to films that exist in our `films` table.

---

## 7. Profile page

Route: `/{username}`

### Private profile
If `visibility = 'private'`: render username, avatar, and a "This profile is private" state. Nothing else — no counts, no Spotlight, no Records. Applies to all viewers except the owner. Private users' Reythings **still count** toward global Reything averages (anonymized), but their Records never appear in any public listing, feed, or the "from your following" strip.

### Public profile
- Banner, avatar, username, display name, pronouns, bio.
- **Stats bar:** Films (all-time watched count) · This Year (Records with `watched_on` in current calendar year) · Collections · Followers · Following.
- **Spotlight:** 0–5 large posters with the user's Reything below each. Auto-sizing: the row centers and scales so 2 films look intentional, not broken. Hidden entirely when empty (on your own profile, shows an "add films" affordance instead).
- **Recent:** last 12 films the user has Watched or Recorded, ordered by activity recency, posters with Reything below where one exists.
- Tabs → Films, Archive, Collections, Watchlist, Likes.

---

## 8. Library views

### Films
One card per film in `user_films where is_watched`. Poster grid.

### Archive
One card per Record, including rewatches. Shows watched date, Reything, review excerpt, rewatch badge.

### Collections
Owned + collaborating, plus a "Following" sub-tab of followed collections.

### Sorting & filtering (applies to Films, Archive, Collections, Watchlist)

**Sort:** date added ↓↑ · watched date ↓↑ (Archive) · release year ↓↑ · title A–Z/Z–A · your Reything ↓↑ · global Reything ↓↑ · runtime ↓↑ · popularity.

**Filter:** decade / year range · genre (multi) · director · release year · your Reything (range, plus "unrated") · has review / no review · rewatches only / first watches only (Archive) · watched year (Archive) · runtime range · language.

**Implementation:** all filtering happens in Postgres against the local `films` table — never against TMDB at request time. Cursor pagination on every list. Filters serialize to querystring so views are linkable.

---

## 9. Collections

- Fields: name (required), description, visibility (`public` | `unlisted` | `private`), ranked flag.
- **Ranked** collections show explicit numbering and use manual `position` ordering; unranked ones default to date-added order but still support the standard sort menu.
- **Collaboration:** owner may add collaborators. **Hard cap 5 total members including the owner.** Enforced at DB (trigger) and API. Collaborators can add/remove/reorder films; only the owner can rename, change visibility, add/remove collaborators, or delete.
- Every item records `added_by` so collaborative collections show attribution.
- **Follow:** any user can follow a public collection. Following = saving it + receiving its updates in the feed. There is no separate "like" for collections; follow count is the social signal.
- **Comments:** flat, no threading, no likes on comments. Same for Records.

---

## 10. Home feed

Anonymous or logged-in, top to bottom:

1. **Recently Popular** — horizontal strip, top ~12 films, "See all" → full paginated view.
   Ranking: `popularity_score`, recomputed hourly as a weighted decay over reyted activity in the trailing 14 days (Records ×3, Watched ×2, Watchlist adds ×1, Collection adds ×1). **Cold start:** while `reyted_activity < threshold`, blend in TMDB `popularity` at a decaying weight. This is a *ranking input only* — TMDB's number is never displayed.
2. **From your following** — recent Records by followed users (poster, avatar, Reything, review excerpt). Only rendered when following ≥ 1 person; otherwise a "find people to follow" module.
3. **Popular reviews this week** — globally, ranked by likes with time decay.
4. **New collections** — recently created or updated public collections worth surfacing.

Feed is computed on read (fan-out-on-read) for v1: query `records` where `user_id IN (following)` ordered by `created_at`, index-supported. Revisit only if p95 latency degrades past ~200ms.

---

## 11. Social & safety

- **Follows** are asymmetric and require no approval. Following a private profile grants no extra access.
- **Likes** exist on Records only (not comments, not collections).
- **Comments** exist on Records and Collections. Flat. Author or content owner can delete.
- **Blocking:** blocked users cannot follow you, see your content, comment on it, or appear in your feed. Blocks are mutual in effect and silent.
- **Reporting:** Records, comments, collections, and users are reportable with a reason enum. Reports go to a moderation queue table.
- **Spoilers:** per-Record flag; masked review body until clicked.
- **Rate limits:** registration, login, password reset, comments, and Record creation all rate-limited per IP and per account.

---

## 12. TMDB integration

- Local `films` table is the source of truth for everything the app queries. TMDB is a **sync source**, not a runtime dependency.
- On first reference to an unknown `tmdb_id` (search result click, import), fetch full details + credits and upsert.
- Nightly job refreshes films touched in the last 30 days and any older than 90 days.
- **Search:** proxy TMDB search for discovery (with short-TTL cache), but any film that gets acted upon is materialized locally first. Consider a local `pg_trgm` search over materialized films as primary, TMDB as fallback for misses.
- **Never store or display TMDB `vote_average` / `vote_count`.** Store `popularity` only as a cold-start ranking input, in a column clearly marked as non-display.
- Attribution: TMDB requires the logo + "This product uses the TMDB API but is not endorsed or certified by TMDB." Place in footer and on the about page. Review TMDB's terms before launch — the API is free for non-commercial use, commercial use requires their approval.
- Images: proxy through your own CDN/image resizer rather than hotlinking, so poster URLs stay stable and sized.

---

## 13. Public API for users

Any user can mint API keys in settings.

- Format: `reyt_live_{24-random-chars}`. Shown once. Stored as SHA-256 hash + a 8-char display prefix.
- Auth: `Authorization: Bearer reyt_live_...` — same middleware as JWT, different resolver.
- **Scopes:** `read:profile`, `read:library`, `write:records`, `write:collections`, `write:watchlist`, `read:social`. Least-privilege by default at creation.
- Rate limit: 60 req/min per key, headers `X-RateLimit-Limit/Remaining/Reset`.
- Keys can be named, revoked, and given an expiry. `last_used_at` shown in settings.
- API keys never grant access to another user's private data, account settings, or auth endpoints.

---

## 14. Technical decisions

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript everywhere | Shared contract types across backend and all clients |
| Backend | Fastify | Fast, schema-first with JSON Schema, low ceremony. NestJS if you want opinionated structure |
| DB | PostgreSQL 16 | Non-negotiable given the aggregation and filtering needs |
| ORM | Drizzle | SQL-first, thin, great TS inference. Prisma is the alternative if you prefer migrations-by-schema |
| Validation | Zod, in a shared `contracts` package | Single source of truth → request validation + client types + OpenAPI generation |
| Frontend | Next.js (App Router) + TanStack Query | Query handles optimistic updates the Reyt Panel needs |
| Styling | Tailwind + CSS variables for theming | Dark-first |
| Auth | Custom (Argon2id + rotating refresh tokens) | Avoid a vendor lock this early |
| Storage | S3-compatible (R2/S3) + image resizing proxy | Never store images in Postgres |
| Jobs | pg-boss (Postgres-backed queue) | Avoids adding Redis on day one |
| Cache | None initially; Redis when measurably needed | |
| Email | Resend or Postmark | Transactional only |

**Repo shape:** pnpm monorepo.
```
reyted/
├─ apps/
│  ├─ api/          # Fastify service
│  └─ web/          # Next.js client
├─ packages/
│  ├─ contracts/    # Zod schemas + inferred types + error codes
│  └─ ui/           # shared components (later, when mobile arrives)
├─ db/
│  ├─ schema.sql
│  └─ migrations/
└─ CLAUDE.md
```

**API conventions**
- Base `/api/v1`. Version in the path, bump only on breaking change.
- Cursor pagination: `?limit=24&cursor=<opaque>` → `{ data: [], next_cursor: string|null }`. No offset pagination anywhere.
- Errors: `{ error: { code: "FILM_NOT_FOUND", message: "...", details: {} } }` with stable machine-readable codes enumerated in `contracts`.
- All timestamps ISO 8601 UTC. All dates (`watched_on`) are plain `YYYY-MM-DD` with no timezone — a watch date is a calendar fact, not an instant.
- Ratings on the wire are decimals `0.5`–`5.0`; in the DB they are integers `1`–`10`. Convert at the boundary, once, in one place.
- Every list endpoint supports the sort/filter vocabulary from §8.

---

## 15. Build order

1. Schema + migrations + seed script
2. Auth (register, verify, login, refresh, reset, delete)
3. TMDB sync service + film upsert + local search
4. `user_films` + Records + Watchlist (the core loop)
5. Film page API + global Reything aggregation
6. Profile + Spotlight + library views with sort/filter
7. Follows + feed
8. Collections + collaboration
9. Likes, comments, blocks, reports
10. API keys
11. Frontend throughout, one slice at a time behind the API

Do not start the frontend before step 4's endpoints are stable, or you'll rewrite it.

---

## 16. Open questions

1. **Spotlight max — 5 confirmed?** Spec assumes 5. It's a single constant (`SPOTLIGHT_MAX`) if you change your mind, but the profile layout is designed around 5.
2. **Should Watchlist be private by default?** Assumed public, toggleable in settings.
3. **Rewatch semantics for `first_watched_at`:** if a user Records a film with a `watched_on` earlier than their existing `first_watched_at`, do we backdate it? Assumed yes.
4. **Review length cap** — assumed 10,000 chars.
5. **Do you want Records without a Reything?** Assumed yes (date + review, no rating is valid).
6. **Non-film TMDB content** — TV, shorts, documentaries are all "movies" in TMDB terms if they're in `/movie`. Assumed: anything TMDB classifies as a movie is eligible, no filtering.
7. **Commercial intent** — affects TMDB licensing. Worth deciding before launch, not after.
