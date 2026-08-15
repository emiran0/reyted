# reyted API v1 — Endpoint Reference

Base: `/api/v1` · Auth: `Authorization: Bearer <jwt | reyt_live_...>`
Pagination: `?limit=&cursor=` → `{ data: [], next_cursor: string|null }`
Ratings on the wire: decimal `0.5`–`5.0`. Dates (`watched_on`): `YYYY-MM-DD`.

`🔒` requires auth · `👁` respects privacy/blocking · `🔑` available to API keys

---

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | username, email, password → user + tokens |
| POST | `/auth/login` | email-or-username + password |
| POST | `/auth/refresh` | rotating refresh token |
| POST | `/auth/logout` | 🔒 revokes current session |
| POST | `/auth/logout-all` | 🔒 revokes all sessions |
| POST | `/auth/verify-email` | token |
| POST | `/auth/verify-email/resend` | 🔒 rate-limited |
| POST | `/auth/password/forgot` | always 200, never leaks existence |
| POST | `/auth/password/reset` | token + new password, revokes all sessions |
| GET | `/auth/username-available?username=` | for registration UX |

## Me

| Method | Path | Notes |
|---|---|---|
| GET | `/me` | 🔒🔑 full private profile + settings |
| PATCH | `/me` | 🔒 display_name, bio, pronouns, username |
| PATCH | `/me/settings` | 🔒 visibility, watchlist_is_public, email |
| POST | `/me/avatar` · `/me/banner` | 🔒 multipart or presigned-URL flow |
| DELETE | `/me/avatar` · `/me/banner` | 🔒 |
| POST | `/me/password` | 🔒 current + new |
| DELETE | `/me` | 🔒 password confirm → soft delete, 30-day grace |
| POST | `/me/onboarding/complete` | 🔒 |
| GET | `/me/sessions` · DELETE `/me/sessions/{id}` | 🔒 |
| GET | `/me/notifications` | 🔒 cursor list |
| POST | `/me/notifications/read` | 🔒 mark all or by ids |

## API keys

| Method | Path | Notes |
|---|---|---|
| GET | `/me/api-keys` | 🔒 never returns the key itself |
| POST | `/me/api-keys` | 🔒 name + scopes → **plaintext key, shown once** |
| DELETE | `/me/api-keys/{id}` | 🔒 revoke |

## Films

| Method | Path | Notes |
|---|---|---|
| GET | `/films/search?q=` | 🔑 local pg_trgm first, TMDB fallback, materializes on miss |
| GET | `/films/popular` | 🔑 Recently Popular, paginated |
| GET | `/films/{idOrSlug}` | 🔑 full detail + global Reything + histogram + counts |
| GET | `/films/{id}/me` | 🔒🔑 **Reyt Panel payload** — watched, rating, watchlist, record_count, collection_ids |
| GET | `/films/{id}/credits` | cast + directors |
| GET | `/films/{id}/similar` | cached strip |
| GET | `/films/{id}/records` | 👁 reviews. `?scope=following\|popular\|recent` |
| GET | `/films/{id}/following-ratings` | 🔒 avatars + Reythings of people you follow |
| GET | `/films/{id}/collections` | 👁 public collections containing this film |
| GET | `/genres` | for filter UI |

## Film state (the core loop)

| Method | Path | Notes |
|---|---|---|
| PUT | `/films/{id}/watched` | 🔒🔑 mark watched. Idempotent. Clears watchlist |
| DELETE | `/films/{id}/watched` | 🔒🔑 **409 `RECORDS_EXIST`** if record_count > 0 |
| PUT | `/films/{id}/watchlist` | 🔒🔑 409 if already watched |
| DELETE | `/films/{id}/watchlist` | 🔒🔑 |

## Records

| Method | Path | Notes |
|---|---|---|
| POST | `/records` | 🔒🔑 film_id, watched_on, rating?, review_text?, contains_spoilers?, is_rewatch?. Sets watched, recomputes cached rating + film aggregates, all in one txn |
| GET | `/records/{id}` | 👁 |
| PATCH | `/records/{id}` | 🔒🔑 author only |
| DELETE | `/records/{id}` | 🔒🔑 soft delete, recomputes cached rating |
| PUT | `/records/{id}/like` · DELETE | 🔒 |
| GET | `/records/{id}/likes` | 👁 |
| GET | `/records/{id}/comments` | 👁 flat |
| POST | `/records/{id}/comments` | 🔒 email-verified only |
| DELETE | `/comments/{id}` | 🔒 author or content owner |

## Users & libraries

| Method | Path | Notes |
|---|---|---|
| GET | `/users/{username}` | 👁 profile + stats. Private → username + avatar only |
| GET | `/users/{username}/films` | 👁🔑 **Films** library, sort+filter |
| GET | `/users/{username}/archive` | 👁🔑 **Archive** (all Records incl. rewatches) |
| GET | `/users/{username}/watchlist` | 👁🔑 |
| GET | `/users/{username}/collections` | 👁🔑 |
| GET | `/users/{username}/spotlight` | 👁 |
| GET | `/users/{username}/likes` | 👁 liked Records |
| GET | `/users/{username}/stats` | 👁 counts + optional year breakdown |
| GET | `/users/{username}/followers` · `/following` | 👁 |
| PUT | `/users/{username}/follow` · DELETE | 🔒 |
| PUT | `/users/{username}/block` · DELETE | 🔒 auto-unfollows both directions |
| GET | `/me/blocks` | 🔒 |
| PUT | `/me/spotlight` | 🔒 replace whole array, 0–5 film_ids, order = position |

**Shared list params:** `sort` (`added`,`watched_date`,`year`,`title`,`my_rating`,`global_rating`,`runtime`,`popularity`) · `order` (`asc`\|`desc`) · `genre[]` · `decade` · `year_from`/`year_to` · `rating_from`/`rating_to` · `unrated` · `has_review` · `rewatch` · `watched_year` · `runtime_min`/`runtime_max` · `language` · `director`

## Collections

| Method | Path | Notes |
|---|---|---|
| POST | `/collections` | 🔒🔑 |
| GET | `/collections/{id}` | 👁 |
| PATCH | `/collections/{id}` | 🔒 owner only for name/visibility/ranked |
| DELETE | `/collections/{id}` | 🔒 owner only |
| GET | `/collections/{id}/items` | 👁 sort+filter |
| POST | `/collections/{id}/items` | 🔒🔑 owner or collaborator. film_id, note? |
| DELETE | `/collections/{id}/items/{filmId}` | 🔒🔑 |
| PUT | `/collections/{id}/items/order` | 🔒 array of film_ids, single txn |
| GET | `/collections/{id}/collaborators` | 👁 |
| POST | `/collections/{id}/collaborators` | 🔒 owner only. **409 `COLLECTION_COLLABORATOR_LIMIT`** at 5 |
| DELETE | `/collections/{id}/collaborators/{userId}` | 🔒 owner, or self-removal |
| PUT | `/collections/{id}/follow` · DELETE | 🔒 |
| GET/POST | `/collections/{id}/comments` | 👁 / 🔒 |
| GET | `/collections/popular` · `/collections/recent` | 👁 discovery |

## Feed & discovery

| Method | Path | Notes |
|---|---|---|
| GET | `/feed` | 🔒 Records from people you follow |
| GET | `/feed/home` | composite: popular films + following activity + popular reviews + new collections. Single call for the home page |
| GET | `/reviews/popular` | 👁 global, like-weighted with time decay |
| GET | `/search?q=&type=` | films, users, collections |

## Moderation

| Method | Path | Notes |
|---|---|---|
| POST | `/reports` | 🔒 subject_type, subject_id, reason, detail? |

---

## Error codes (enumerate in `packages/contracts`)

`VALIDATION_ERROR` · `UNAUTHORIZED` · `FORBIDDEN` · `NOT_FOUND` · `USERNAME_TAKEN` ·
`EMAIL_TAKEN` · `EMAIL_NOT_VERIFIED` · `INVALID_CREDENTIALS` · `TOKEN_EXPIRED` ·
`RECORDS_EXIST` · `ALREADY_WATCHED` · `SPOTLIGHT_LIMIT` · `COLLECTION_COLLABORATOR_LIMIT` ·
`NOT_COLLABORATOR` · `BLOCKED` · `PROFILE_PRIVATE` · `RATE_LIMITED` · `TMDB_UNAVAILABLE`

## Response shape rules

- A film reference embedded anywhere is always the same object: `{ id, tmdb_id, slug, title, year, poster_path, runtime_minutes }`. Never a bare id.
- A user reference is always `{ id, username, display_name, avatar_url }`.
- List endpoints never return counts of the whole set (expensive); return `next_cursor` only. Where a total is genuinely needed (profile stats), it comes from a denormalized counter.
