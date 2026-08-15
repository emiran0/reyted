/**
 * Drizzle mirror of db/migrations/*.sql.
 *
 * The SQL migrations are the source of truth for the data model — this file
 * exists so queries are typed, not so the schema can be generated from TS.
 * When a migration changes a table, update it here in the same commit; the
 * schema-drift test (test/schema-drift.test.ts) fails if the two diverge.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { calendarDate, citext, inet } from "./types.js";

// ============================================================ ENUMS

export const profileVisibility = pgEnum("profile_visibility", ["public", "private"]);
export const collectionVisibility = pgEnum("collection_visibility", ["public", "unlisted", "private"]);
export const collaboratorRole = pgEnum("collaborator_role", ["owner", "editor"]);
export const creditType = pgEnum("credit_type", ["director", "cast"]);
export const reportSubject = pgEnum("report_subject", ["record", "comment", "collection", "user"]);
export const reportStatus = pgEnum("report_status", ["open", "reviewing", "resolved", "dismissed"]);
export const notificationKind = pgEnum("notification_kind", [
  "follow",
  "record_like",
  "record_comment",
  "collection_comment",
  "collection_invite",
  "collection_updated",
]);

// ============================================================ USERS

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    username: citext("username").notNull().unique(),
    email: citext("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),

    displayName: text("display_name"),
    bio: text("bio"),
    pronouns: text("pronouns"),
    avatarUrl: text("avatar_url"),
    bannerUrl: text("banner_url"),

    visibility: profileVisibility("visibility").notNull().default("public"),
    watchlistIsPublic: boolean("watchlist_is_public").notNull().default(true),

    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
    usernameChangedAt: timestamp("username_changed_at", { withTimezone: true }),

    followerCount: integer("follower_count").notNull().default(0),
    followingCount: integer("following_count").notNull().default(0),
    watchedCount: integer("watched_count").notNull().default(0),
    collectionCount: integer("collection_count").notNull().default(0),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("users_active").on(t.createdAt)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(),
    refreshTokenHash: text("refresh_token_hash").notNull().unique(),
    userAgent: text("user_agent"),
    ipAddress: inet("ip_address"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    payload: jsonb("payload"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_tokens_user").on(t.userId, t.purpose)],
);

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    scopes: text("scopes").array().notNull().default(sql`'{}'`),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("api_keys_user").on(t.userId)],
);

// ============================================================ FILMS

export const films = pgTable(
  "films",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tmdbId: integer("tmdb_id").notNull().unique(),
    imdbId: text("imdb_id"),

    title: text("title").notNull(),
    originalTitle: text("original_title"),
    slug: text("slug").notNull(),
    releaseDate: calendarDate("release_date"),
    releaseYear: smallint("release_year").generatedAlwaysAs(
      sql`(EXTRACT(YEAR FROM release_date)::SMALLINT)`,
    ),
    runtimeMinutes: smallint("runtime_minutes"),
    overview: text("overview"),
    tagline: text("tagline"),
    posterPath: text("poster_path"),
    backdropPath: text("backdrop_path"),
    originalLanguage: text("original_language"),
    adult: boolean("adult").notNull().default(false),

    /**
     * RANKING INPUT ONLY (CLAUDE.md invariant 6). This column must never be
     * selected into a response body or a template — only into a scoring query.
     */
    tmdbPopularity: real("tmdb_popularity").notNull().default(0),

    reythingCount: integer("reything_count").notNull().default(0),
    reythingSum: integer("reything_sum").notNull().default(0),
    reythingAvg: numeric("reything_avg", { precision: 3, scale: 2 }),
    reythingHist: smallint("reything_hist").array().notNull().default(sql`'{0,0,0,0,0,0,0,0,0,0}'`),
    watcherCount: integer("watcher_count").notNull().default(0),
    recordCount: integer("record_count").notNull().default(0),
    spotlightCount: integer("spotlight_count").notNull().default(0),
    collectionCount: integer("collection_count").notNull().default(0),
    watchlistCount: integer("watchlist_count").notNull().default(0),
    popularityScore: real("popularity_score").notNull().default(0),

    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("films_popularity").on(t.popularityScore), index("films_year").on(t.releaseYear)],
);

export const genres = pgTable("genres", {
  id: smallint("id").primaryKey(),
  name: text("name").notNull(),
});

export const filmGenres = pgTable(
  "film_genres",
  {
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    genreId: smallint("genre_id")
      .notNull()
      .references(() => genres.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.filmId, t.genreId] }), index("film_genres_genre").on(t.genreId)],
);

export const people = pgTable("people", {
  id: uuid("id").primaryKey().defaultRandom(),
  tmdbId: integer("tmdb_id").notNull().unique(),
  name: text("name").notNull(),
  profilePath: text("profile_path"),
});

export const filmCredits = pgTable(
  "film_credits",
  {
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    creditType: creditType("credit_type").notNull(),
    characterName: text("character_name"),
    sortOrder: smallint("sort_order").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.filmId, t.personId, t.creditType] }),
    index("film_credits_person").on(t.personId, t.creditType),
    index("film_credits_film").on(t.filmId, t.creditType, t.sortOrder),
  ],
);

export const filmSimilar = pgTable(
  "film_similar",
  {
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    similarFilmId: uuid("similar_film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    sortOrder: smallint("sort_order").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.filmId, t.similarFilmId] })],
);

// ============================================================ CORE STATE (SPEC §3)

export const userFilms = pgTable(
  "user_films",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),

    isWatched: boolean("is_watched").notNull().default(false),
    firstWatchedAt: calendarDate("first_watched_at"),
    /** Cache of the most recent Record's rating (CLAUDE.md invariant 5). */
    ratingHalf: smallint("rating_half"),
    ratedAt: timestamp("rated_at", { withTimezone: true }),
    inWatchlist: boolean("in_watchlist").notNull().default(false),
    watchlistAddedAt: timestamp("watchlist_added_at", { withTimezone: true }),
    recordCount: integer("record_count").notNull().default(0),
    lastRecordedOn: calendarDate("last_recorded_on"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.filmId] }),
    index("user_films_library").on(t.userId, t.createdAt),
    index("user_films_watchlist").on(t.userId, t.watchlistAddedAt),
    index("user_films_rated").on(t.filmId, t.ratingHalf),
    index("user_films_by_film").on(t.filmId),
  ],
);

export const records = pgTable(
  "records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),

    watchedOn: calendarDate("watched_on").notNull(),
    ratingHalf: smallint("rating_half"),
    reviewText: text("review_text"),
    containsSpoilers: boolean("contains_spoilers").notNull().default(false),
    isRewatch: boolean("is_rewatch").notNull().default(false),

    likeCount: integer("like_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("records_archive").on(t.userId, t.watchedOn, t.createdAt),
    index("records_feed").on(t.userId, t.createdAt),
    index("records_film").on(t.filmId, t.createdAt),
  ],
);

export const recordLikes = pgTable(
  "record_likes",
  {
    recordId: uuid("record_id")
      .notNull()
      .references(() => records.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.recordId, t.userId] }), index("record_likes_user").on(t.userId)],
);

// ============================================================ SPOTLIGHT

export const spotlightFilms = pgTable(
  "spotlight_films",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.filmId] }),
    uniqueIndex("spotlight_position_unique").on(t.userId, t.position),
  ],
);

// ============================================================ COLLECTIONS

export const collections = pgTable(
  "collections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    visibility: collectionVisibility("visibility").notNull().default("public"),
    isRanked: boolean("is_ranked").notNull().default(false),

    filmCount: integer("film_count").notNull().default(0),
    followerCount: integer("follower_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("collections_owner").on(t.ownerId, t.updatedAt)],
);

export const collectionItems = pgTable(
  "collection_items",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    filmId: uuid("film_id")
      .notNull()
      .references(() => films.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    note: text("note"),
    addedBy: uuid("added_by").references(() => users.id, { onDelete: "set null" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.filmId] }),
    index("collection_items_order").on(t.collectionId, t.position),
    index("collection_items_film").on(t.filmId),
  ],
);

export const collectionCollaborators = pgTable(
  "collection_collaborators",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: collaboratorRole("role").notNull().default("editor"),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.userId] }),
    index("collection_collaborators_user").on(t.userId),
  ],
);

export const collectionFollows = pgTable(
  "collection_follows",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collections.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.collectionId, t.userId] }),
    index("collection_follows_user").on(t.userId),
  ],
);

// ============================================================ SOCIAL

export const follows = pgTable(
  "follows",
  {
    followerId: uuid("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followeeId: uuid("followee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] }), index("follows_followee").on(t.followeeId)],
);

export const blocks = pgTable(
  "blocks",
  {
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index("blocks_blocked").on(t.blockedId)],
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recordId: uuid("record_id").references(() => records.id, { onDelete: "cascade" }),
    collectionId: uuid("collection_id").references(() => collections.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("comments_record").on(t.recordId, t.createdAt),
    index("comments_collection").on(t.collectionId, t.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    subject: jsonb("subject").notNull().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_inbox").on(t.userId, t.createdAt)],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectType: reportSubject("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    reason: text("reason").notNull(),
    detail: text("detail"),
    status: reportStatus("status").notNull().default("open"),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reports_queue").on(t.status, t.createdAt)],
);
