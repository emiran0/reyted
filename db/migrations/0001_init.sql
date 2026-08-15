-- reyted — PostgreSQL 16 schema
-- Conventions:
--   * All ratings ("Reythings") are stored as INTEGER half-stars 1..10.
--     API exposes decimals 0.5..5.0. Convert exactly once, at the API boundary.
--   * All soft-deletable tables use deleted_at; queries MUST filter it.
--   * Denormalized counters are maintained by triggers or the service layer —
--     pick one and be consistent (recommended: service layer, inside the same txn).

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;     -- case-insensitive username/email
CREATE EXTENSION IF NOT EXISTS pg_trgm;    -- local film title search

-- ============================================================ ENUMS

CREATE TYPE profile_visibility     AS ENUM ('public', 'private');
CREATE TYPE collection_visibility  AS ENUM ('public', 'unlisted', 'private');
CREATE TYPE collaborator_role      AS ENUM ('owner', 'editor');
CREATE TYPE credit_type            AS ENUM ('director', 'cast');
CREATE TYPE report_subject         AS ENUM ('record', 'comment', 'collection', 'user');
CREATE TYPE report_status          AS ENUM ('open', 'reviewing', 'resolved', 'dismissed');
CREATE TYPE notification_kind      AS ENUM ('follow', 'record_like', 'record_comment',
                                            'collection_comment', 'collection_invite',
                                            'collection_updated');

-- ============================================================ USERS

CREATE TABLE users (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username                CITEXT NOT NULL UNIQUE,
  email                   CITEXT NOT NULL UNIQUE,
  password_hash           TEXT NOT NULL,

  display_name            TEXT,
  bio                     TEXT,
  pronouns                TEXT,
  avatar_url              TEXT,
  banner_url              TEXT,

  visibility              profile_visibility NOT NULL DEFAULT 'public',
  watchlist_is_public     BOOLEAN NOT NULL DEFAULT TRUE,

  email_verified_at       TIMESTAMPTZ,
  onboarding_completed_at TIMESTAMPTZ,
  username_changed_at     TIMESTAMPTZ,

  -- denormalized counters
  follower_count          INTEGER NOT NULL DEFAULT 0,
  following_count         INTEGER NOT NULL DEFAULT 0,
  watched_count           INTEGER NOT NULL DEFAULT 0,
  collection_count        INTEGER NOT NULL DEFAULT 0,

  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at              TIMESTAMPTZ,   -- soft delete, 30-day grace

  CONSTRAINT username_format CHECK (username ~ '^[a-z0-9_]{3,20}$'),
  CONSTRAINT bio_length      CHECK (bio IS NULL OR length(bio) <= 500),
  CONSTRAINT pronouns_length CHECK (pronouns IS NULL OR length(pronouns) <= 40)
);
CREATE INDEX users_username_trgm ON users USING gin (username gin_trgm_ops);
CREATE INDEX users_active        ON users (created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE sessions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id          UUID NOT NULL,              -- rotation family; revoke all on reuse
  refresh_token_hash TEXT NOT NULL UNIQUE,
  user_agent         TEXT,
  ip_address         INET,
  expires_at         TIMESTAMPTZ NOT NULL,
  revoked_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE auth_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL CHECK (purpose IN ('email_verify', 'password_reset', 'email_change')),
  token_hash TEXT NOT NULL UNIQUE,
  payload    JSONB,                              -- e.g. new email for email_change
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_user ON auth_tokens (user_id, purpose) WHERE used_at IS NULL;

CREATE TABLE api_keys (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  key_prefix   TEXT NOT NULL,                    -- displayable, e.g. 'reyt_live_a1b2c3d4'
  key_hash     TEXT NOT NULL UNIQUE,             -- sha256 of full key
  scopes       TEXT[] NOT NULL DEFAULT '{}',
  last_used_at TIMESTAMPTZ,
  expires_at   TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX api_keys_user ON api_keys (user_id) WHERE revoked_at IS NULL;

-- ============================================================ FILMS

CREATE TABLE films (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tmdb_id           INTEGER NOT NULL UNIQUE,
  imdb_id           TEXT,

  title             TEXT NOT NULL,
  original_title    TEXT,
  slug              TEXT NOT NULL,               -- '{tmdb_id}-{title}-{year}'
  release_date      DATE,
  release_year      SMALLINT GENERATED ALWAYS AS
                      (EXTRACT(YEAR FROM release_date)::SMALLINT) STORED,
  runtime_minutes   SMALLINT,
  overview          TEXT,
  tagline           TEXT,
  poster_path       TEXT,
  backdrop_path     TEXT,
  original_language TEXT,
  adult             BOOLEAN NOT NULL DEFAULT FALSE,

  -- TMDB popularity: RANKING INPUT ONLY. Never render this. Never render vote_average.
  tmdb_popularity   REAL NOT NULL DEFAULT 0,

  -- reyted-native aggregates (one Reything per user per film)
  reything_count    INTEGER NOT NULL DEFAULT 0,
  reything_sum      INTEGER NOT NULL DEFAULT 0,  -- sum of half-stars
  reything_avg      NUMERIC(3,2),                -- 0.50..5.00, maintained on write
  reything_hist     SMALLINT[] NOT NULL DEFAULT '{0,0,0,0,0,0,0,0,0,0}',
  watcher_count     INTEGER NOT NULL DEFAULT 0,
  record_count      INTEGER NOT NULL DEFAULT 0,
  spotlight_count   INTEGER NOT NULL DEFAULT 0,
  collection_count  INTEGER NOT NULL DEFAULT 0,
  watchlist_count   INTEGER NOT NULL DEFAULT 0,
  popularity_score  REAL NOT NULL DEFAULT 0,     -- recomputed hourly, see SPEC §10

  synced_at         TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX films_title_trgm  ON films USING gin (title gin_trgm_ops);
CREATE INDEX films_popularity  ON films (popularity_score DESC);
CREATE INDEX films_year        ON films (release_year DESC NULLS LAST);
CREATE INDEX films_reything    ON films (reything_avg DESC NULLS LAST) WHERE reything_count >= 10;
CREATE INDEX films_stale       ON films (synced_at NULLS FIRST);

CREATE TABLE genres (
  id   SMALLINT PRIMARY KEY,                     -- TMDB genre id
  name TEXT NOT NULL
);

CREATE TABLE film_genres (
  film_id  UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,
  genre_id SMALLINT NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
  PRIMARY KEY (film_id, genre_id)
);
CREATE INDEX film_genres_genre ON film_genres (genre_id);

CREATE TABLE people (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tmdb_id      INTEGER NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  profile_path TEXT
);
CREATE INDEX people_name_trgm ON people USING gin (name gin_trgm_ops);

CREATE TABLE film_credits (
  film_id        UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,
  person_id      UUID NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  credit_type    credit_type NOT NULL,
  character_name TEXT,
  sort_order     SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (film_id, person_id, credit_type)
);
CREATE INDEX film_credits_person ON film_credits (person_id, credit_type);
CREATE INDEX film_credits_film   ON film_credits (film_id, credit_type, sort_order);

-- Cached TMDB similarity, refreshed with the film
CREATE TABLE film_similar (
  film_id         UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,
  similar_film_id UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,
  sort_order      SMALLINT NOT NULL DEFAULT 0,
  PRIMARY KEY (film_id, similar_film_id),
  CONSTRAINT no_self_similar CHECK (film_id <> similar_film_id)
);

-- ============================================================ CORE STATE (SPEC §3)

CREATE TABLE user_films (
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  film_id          UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,

  is_watched       BOOLEAN NOT NULL DEFAULT FALSE,
  first_watched_at DATE,
  rating_half      SMALLINT,                     -- cache of most recent Record's rating
  rated_at         TIMESTAMPTZ,
  in_watchlist     BOOLEAN NOT NULL DEFAULT FALSE,
  watchlist_added_at TIMESTAMPTZ,
  record_count     INTEGER NOT NULL DEFAULT 0,
  last_recorded_on DATE,

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  PRIMARY KEY (user_id, film_id),
  CONSTRAINT rating_range      CHECK (rating_half IS NULL OR rating_half BETWEEN 1 AND 10),
  -- A Record implies Watched. Enforced here so no code path can violate it.
  CONSTRAINT records_imply_watched CHECK (record_count = 0 OR is_watched),
  -- A film cannot be both watched and on the watchlist.
  CONSTRAINT watchlist_excludes_watched CHECK (NOT (is_watched AND in_watchlist))
);
CREATE INDEX user_films_library   ON user_films (user_id, created_at DESC) WHERE is_watched;
CREATE INDEX user_films_watchlist ON user_films (user_id, watchlist_added_at DESC) WHERE in_watchlist;
CREATE INDEX user_films_rated     ON user_films (film_id, rating_half) WHERE rating_half IS NOT NULL;
CREATE INDEX user_films_by_film   ON user_films (film_id) WHERE is_watched;

CREATE TABLE records (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  film_id          UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,

  watched_on       DATE NOT NULL DEFAULT CURRENT_DATE,   -- calendar fact, no timezone
  rating_half      SMALLINT,
  review_text      TEXT,
  contains_spoilers BOOLEAN NOT NULL DEFAULT FALSE,
  is_rewatch       BOOLEAN NOT NULL DEFAULT FALSE,

  like_count       INTEGER NOT NULL DEFAULT 0,
  comment_count    INTEGER NOT NULL DEFAULT 0,

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ,

  CONSTRAINT rating_range   CHECK (rating_half IS NULL OR rating_half BETWEEN 1 AND 10),
  CONSTRAINT review_length  CHECK (review_text IS NULL OR length(review_text) <= 10000),
  CONSTRAINT not_future     CHECK (watched_on <= CURRENT_DATE + 1)  -- +1 day for TZ slack
);
-- FK to the parent state row keeps the two layers consistent
ALTER TABLE records ADD CONSTRAINT records_user_film_fk
  FOREIGN KEY (user_id, film_id) REFERENCES user_films (user_id, film_id) ON DELETE CASCADE;

CREATE INDEX records_archive  ON records (user_id, watched_on DESC, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX records_feed     ON records (user_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX records_film     ON records (film_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX records_reviews  ON records (film_id, like_count DESC, created_at DESC)
  WHERE deleted_at IS NULL AND review_text IS NOT NULL;
CREATE INDEX records_year     ON records (user_id, watched_on) WHERE deleted_at IS NULL;
CREATE INDEX records_popular  ON records (like_count DESC, created_at DESC)
  WHERE deleted_at IS NULL AND review_text IS NOT NULL;

CREATE TABLE record_likes (
  record_id  UUID NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (record_id, user_id)
);
CREATE INDEX record_likes_user ON record_likes (user_id, created_at DESC);

-- ============================================================ SPOTLIGHT

CREATE TABLE spotlight_films (
  user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  film_id  UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,
  position SMALLINT NOT NULL,
  PRIMARY KEY (user_id, film_id),
  CONSTRAINT position_range CHECK (position BETWEEN 1 AND 5)
);
-- DEFERRABLE so reordering can happen in a single transaction without collisions:
--   BEGIN; SET CONSTRAINTS spotlight_position_unique DEFERRED; ...updates...; COMMIT;
ALTER TABLE spotlight_films ADD CONSTRAINT spotlight_position_unique
  UNIQUE (user_id, position) DEFERRABLE INITIALLY IMMEDIATE;

-- ============================================================ COLLECTIONS

CREATE TABLE collections (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  slug           TEXT NOT NULL,
  description    TEXT,
  visibility     collection_visibility NOT NULL DEFAULT 'public',
  is_ranked      BOOLEAN NOT NULL DEFAULT FALSE,

  film_count     INTEGER NOT NULL DEFAULT 0,
  follower_count INTEGER NOT NULL DEFAULT 0,
  comment_count  INTEGER NOT NULL DEFAULT 0,

  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,

  CONSTRAINT name_length CHECK (length(name) BETWEEN 1 AND 100),
  CONSTRAINT desc_length CHECK (description IS NULL OR length(description) <= 2000),
  UNIQUE (owner_id, slug)
);
CREATE INDEX collections_owner  ON collections (owner_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX collections_public ON collections (updated_at DESC)
  WHERE deleted_at IS NULL AND visibility = 'public';

CREATE TABLE collection_items (
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  film_id       UUID NOT NULL REFERENCES films(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  note          TEXT,
  added_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, film_id),
  CONSTRAINT note_length CHECK (note IS NULL OR length(note) <= 500)
);
CREATE INDEX collection_items_order ON collection_items (collection_id, position);
CREATE INDEX collection_items_film  ON collection_items (film_id);

CREATE TABLE collection_collaborators (
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          collaborator_role NOT NULL DEFAULT 'editor',
  added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, user_id)
);
CREATE INDEX collection_collaborators_user ON collection_collaborators (user_id);

-- Hard cap: 5 members total including the owner (SPEC §9)
CREATE OR REPLACE FUNCTION enforce_collaborator_cap() RETURNS TRIGGER AS $$
BEGIN
  IF (SELECT count(*) FROM collection_collaborators
      WHERE collection_id = NEW.collection_id) > 5 THEN
    RAISE EXCEPTION 'COLLECTION_COLLABORATOR_LIMIT: max 5 members per collection';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER collaborator_cap
  AFTER INSERT ON collection_collaborators
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION enforce_collaborator_cap();

CREATE TABLE collection_follows (
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, user_id)
);
CREATE INDEX collection_follows_user ON collection_follows (user_id, created_at DESC);

-- ============================================================ SOCIAL

CREATE TABLE follows (
  follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CONSTRAINT no_self_follow CHECK (follower_id <> followee_id)
);
CREATE INDEX follows_followee ON follows (followee_id, created_at DESC);

CREATE TABLE blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT no_self_block CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked ON blocks (blocked_id);

-- Flat comments on Records and Collections. Exactly one parent. No threading, no likes.
CREATE TABLE comments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  record_id     UUID REFERENCES records(id) ON DELETE CASCADE,
  collection_id UUID REFERENCES collections(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ,
  CONSTRAINT body_length CHECK (length(body) BETWEEN 1 AND 2000),
  CONSTRAINT exactly_one_parent CHECK (
    (record_id IS NOT NULL)::int + (collection_id IS NOT NULL)::int = 1
  )
);
CREATE INDEX comments_record     ON comments (record_id, created_at) WHERE deleted_at IS NULL;
CREATE INDEX comments_collection ON comments (collection_id, created_at) WHERE deleted_at IS NULL;

CREATE TABLE notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- recipient
  actor_id   UUID REFERENCES users(id) ON DELETE CASCADE,
  kind       notification_kind NOT NULL,
  subject    JSONB NOT NULL DEFAULT '{}',    -- { record_id, collection_id, film_id, ... }
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_inbox ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread ON notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_type  report_subject NOT NULL,
  subject_id    UUID NOT NULL,
  reason        TEXT NOT NULL,
  detail        TEXT,
  status        report_status NOT NULL DEFAULT 'open',
  resolved_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reports_queue ON reports (status, created_at) WHERE status IN ('open', 'reviewing');

-- ============================================================ NOTES
--
-- Counter maintenance: do it in the service layer inside the same transaction as
-- the mutation. Triggers are tempting but make the write path opaque and
-- hard to test. Add a nightly reconciliation job that recomputes every
-- denormalized counter from source and logs drift.
--
-- "Recorded this year" is NOT denormalized — it's a live query against
-- records_year, because the value changes meaning at every new year:
--   SELECT count(*) FROM records
--   WHERE user_id = $1 AND deleted_at IS NULL
--     AND watched_on >= date_trunc('year', CURRENT_DATE);
--
-- Global Reything is computed from user_films.rating_half (one per user per
-- film), NOT from records.rating_half, so rewatches never double-vote.
