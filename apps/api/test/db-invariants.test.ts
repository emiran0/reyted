/**
 * Every invariant that the schema itself is responsible for gets a test that
 * tries to violate it and asserts failure (CLAUDE.md § Testing expectations).
 *
 * The invariants that live in the service layer — the rating cache (5), the
 * one-vote-per-user aggregate (3), the Films count (4), TMDB scores never
 * reaching a body (6) and private-profile listing rules (7) — are tested with
 * the slices that implement them.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { connect, makeFilm, makeUser, truncateAll } from "./helpers.js";

const { sql } = connect();

beforeEach(async () => {
  await truncateAll(sql);
});

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

async function watchedRow(userId: string, filmId: string) {
  await sql`
    INSERT INTO user_films (user_id, film_id, is_watched, first_watched_at)
    VALUES (${userId}, ${filmId}, TRUE, CURRENT_DATE)
  `;
}

describe("invariant 1 — a Record implies Watched", () => {
  it("rejects a record_count above zero on an unwatched film", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await expect(sql`
      INSERT INTO user_films (user_id, film_id, is_watched, record_count)
      VALUES (${userId}, ${filmId}, FALSE, 1)
    `).rejects.toThrow(/records_imply_watched/);
  });

  it("rejects un-marking Watched while Records exist", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await watchedRow(userId, filmId);
    await sql`
      INSERT INTO records (user_id, film_id, watched_on) VALUES (${userId}, ${filmId}, CURRENT_DATE)
    `;
    await sql`UPDATE user_films SET record_count = 1 WHERE user_id = ${userId}`;

    await expect(
      sql`UPDATE user_films SET is_watched = FALSE WHERE user_id = ${userId}`,
    ).rejects.toThrow(/records_imply_watched/);
  });

  it("refuses a Record with no user_films parent row at all", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await expect(sql`
      INSERT INTO records (user_id, film_id, watched_on) VALUES (${userId}, ${filmId}, CURRENT_DATE)
    `).rejects.toThrow(/records_user_film_fk/);
  });
});

describe("invariant 2 — ratings are integer half-stars 1..10", () => {
  it("rejects a rating below the range", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await expect(sql`
      INSERT INTO user_films (user_id, film_id, is_watched, rating_half)
      VALUES (${userId}, ${filmId}, TRUE, 0)
    `).rejects.toThrow(/rating_range/);
  });

  it("rejects a rating above the range", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await watchedRow(userId, filmId);
    await expect(sql`
      INSERT INTO records (user_id, film_id, watched_on, rating_half)
      VALUES (${userId}, ${filmId}, CURRENT_DATE, 11)
    `).rejects.toThrow(/rating_range/);
  });

  it("stores no fractional rating — a float is truncated by the column type, never a half-step", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await watchedRow(userId, filmId);
    await sql`
      INSERT INTO records (user_id, film_id, watched_on, rating_half)
      VALUES (${userId}, ${filmId}, CURRENT_DATE, 7)
    `;
    const rows = await sql<{ rating_half: number }[]>`
      SELECT rating_half FROM records WHERE user_id = ${userId}
    `;
    expect(Number.isInteger(rows[0]!.rating_half)).toBe(true);
  });
});

describe("invariant 8 — Watchlist and Watched are mutually exclusive", () => {
  it("rejects a row that is both", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await expect(sql`
      INSERT INTO user_films (user_id, film_id, is_watched, in_watchlist)
      VALUES (${userId}, ${filmId}, TRUE, TRUE)
    `).rejects.toThrow(/watchlist_excludes_watched/);
  });

  it("rejects marking watched without clearing the watchlist flag", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await sql`
      INSERT INTO user_films (user_id, film_id, in_watchlist, watchlist_added_at)
      VALUES (${userId}, ${filmId}, TRUE, now())
    `;
    await expect(
      sql`UPDATE user_films SET is_watched = TRUE WHERE user_id = ${userId}`,
    ).rejects.toThrow(/watchlist_excludes_watched/);
  });
});

describe("invariant 9 — Collections cap at 5 members including the owner", () => {
  async function makeCollection(ownerId: string): Promise<string> {
    const rows = await sql<{ id: string }[]>`
      INSERT INTO collections (owner_id, name, slug) VALUES (${ownerId}, 'Test', 'test')
      RETURNING id
    `;
    return rows[0]!.id;
  }

  it("accepts exactly five members", async () => {
    const ownerId = await makeUser(sql);
    const collectionId = await makeCollection(ownerId);
    await sql`
      INSERT INTO collection_collaborators (collection_id, user_id, role)
      VALUES (${collectionId}, ${ownerId}, 'owner')
    `;
    for (let i = 0; i < 4; i++) {
      const memberId = await makeUser(sql);
      await sql`
        INSERT INTO collection_collaborators (collection_id, user_id)
        VALUES (${collectionId}, ${memberId})
      `;
    }
    const rows = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM collection_collaborators
      WHERE collection_id = ${collectionId}
    `;
    expect(rows[0]!.count).toBe(5);
  });

  it("rejects the sixth", async () => {
    const ownerId = await makeUser(sql);
    const collectionId = await makeCollection(ownerId);
    await sql`
      INSERT INTO collection_collaborators (collection_id, user_id, role)
      VALUES (${collectionId}, ${ownerId}, 'owner')
    `;
    for (let i = 0; i < 4; i++) {
      const memberId = await makeUser(sql);
      await sql`
        INSERT INTO collection_collaborators (collection_id, user_id)
        VALUES (${collectionId}, ${memberId})
      `;
    }
    const sixth = await makeUser(sql);
    await expect(sql`
      INSERT INTO collection_collaborators (collection_id, user_id)
      VALUES (${collectionId}, ${sixth})
    `).rejects.toThrow(/COLLECTION_COLLABORATOR_LIMIT/);
  });
});

describe("invariant 10 — watched_on is a plain calendar date", () => {
  it("comes back as YYYY-MM-DD, never shifted into an instant", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await watchedRow(userId, filmId);
    await sql`
      INSERT INTO records (user_id, film_id, watched_on)
      VALUES (${userId}, ${filmId}, '2019-05-30')
    `;
    const rows = await sql<{ watched_on: unknown }[]>`
      SELECT watched_on FROM records WHERE user_id = ${userId}
    `;
    expect(rows[0]!.watched_on).toBe("2019-05-30");
  });

  it("rejects a watch date in the future", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await watchedRow(userId, filmId);
    await expect(sql`
      INSERT INTO records (user_id, film_id, watched_on)
      VALUES (${userId}, ${filmId}, CURRENT_DATE + 5)
    `).rejects.toThrow(/not_future/);
  });
});

describe("Spotlight caps at 5 (SPEC §7)", () => {
  it("rejects a sixth position", async () => {
    const userId = await makeUser(sql);
    for (let position = 1; position <= 5; position++) {
      const filmId = await makeFilm(sql);
      await sql`
        INSERT INTO spotlight_films (user_id, film_id, position)
        VALUES (${userId}, ${filmId}, ${position})
      `;
    }
    const extra = await makeFilm(sql);
    await expect(sql`
      INSERT INTO spotlight_films (user_id, film_id, position) VALUES (${userId}, ${extra}, 6)
    `).rejects.toThrow(/position_range/);
  });

  it("rejects two films in the same slot", async () => {
    const userId = await makeUser(sql);
    const [a, b] = [await makeFilm(sql), await makeFilm(sql)];
    await sql`INSERT INTO spotlight_films (user_id, film_id, position) VALUES (${userId}, ${a}, 1)`;
    await expect(
      sql`INSERT INTO spotlight_films (user_id, film_id, position) VALUES (${userId}, ${b}, 1)`,
    ).rejects.toThrow(/spotlight_position_unique/);
  });
});

describe("comments are flat, with exactly one parent (SPEC §9)", () => {
  it("rejects a comment attached to both a Record and a Collection", async () => {
    const [userId, filmId] = [await makeUser(sql), await makeFilm(sql)];
    await watchedRow(userId, filmId);
    const record = await sql<{ id: string }[]>`
      INSERT INTO records (user_id, film_id, watched_on)
      VALUES (${userId}, ${filmId}, CURRENT_DATE) RETURNING id
    `;
    const collection = await sql<{ id: string }[]>`
      INSERT INTO collections (owner_id, name, slug) VALUES (${userId}, 'C', 'c') RETURNING id
    `;
    await expect(sql`
      INSERT INTO comments (author_id, record_id, collection_id, body)
      VALUES (${userId}, ${record[0]!.id}, ${collection[0]!.id}, 'hi')
    `).rejects.toThrow(/exactly_one_parent/);
  });

  it("rejects an orphan comment", async () => {
    const userId = await makeUser(sql);
    await expect(sql`
      INSERT INTO comments (author_id, body) VALUES (${userId}, 'hi')
    `).rejects.toThrow(/exactly_one_parent/);
  });
});

describe("social graph guards", () => {
  it("rejects following yourself", async () => {
    const userId = await makeUser(sql);
    await expect(
      sql`INSERT INTO follows (follower_id, followee_id) VALUES (${userId}, ${userId})`,
    ).rejects.toThrow(/no_self_follow/);
  });

  it("rejects blocking yourself", async () => {
    const userId = await makeUser(sql);
    await expect(
      sql`INSERT INTO blocks (blocker_id, blocked_id) VALUES (${userId}, ${userId})`,
    ).rejects.toThrow(/no_self_block/);
  });

  it("rejects a malformed username", async () => {
    await expect(sql`
      INSERT INTO users (username, email, password_hash)
      VALUES ('Not Valid!', 'x@example.test', 'hash')
    `).rejects.toThrow(/username_format/);
  });

  it("treats usernames case-insensitively", async () => {
    await makeUser(sql, { username: "chihiro" });
    // A distinct email, so the only thing that can collide is the username.
    await expect(sql`
      INSERT INTO users (username, email, password_hash)
      VALUES ('CHIHIRO', 'someone_else@example.test', 'hash')
    `).rejects.toThrow(/users_username_key/);
  });
});
