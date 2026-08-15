import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { databaseUrl } from "../src/config/env.js";
import * as schema from "../src/db/schema.js";

export type TestDb = ReturnType<typeof drizzle<typeof schema>>;

export function connect() {
  const sql = postgres(databaseUrl(), { max: 2, onnotice: () => {} });
  return { sql, db: drizzle(sql, { schema }) };
}

/** Truncates every table between tests, leaving the schema in place. */
export async function truncateAll(sql: postgres.Sql): Promise<void> {
  await sql.unsafe(`
    DO $$
    DECLARE tables TEXT;
    BEGIN
      SELECT string_agg(format('%I.%I', schemaname, tablename), ', ')
        INTO tables
        FROM pg_tables
       WHERE schemaname = 'public' AND tablename <> 'schema_migrations';
      IF tables IS NOT NULL THEN
        EXECUTE 'TRUNCATE TABLE ' || tables || ' RESTART IDENTITY CASCADE';
      END IF;
    END $$;
  `);
}

let userSeq = 0;

export async function makeUser(
  sql: postgres.Sql,
  overrides: { username?: string; visibility?: "public" | "private" } = {},
): Promise<string> {
  userSeq += 1;
  const username = overrides.username ?? `tester_${userSeq}`;
  const rows = await sql<{ id: string }[]>`
    INSERT INTO users (username, email, password_hash, visibility)
    VALUES (${username}, ${`${username}@example.test`}, 'not-a-real-hash',
            ${overrides.visibility ?? "public"}::profile_visibility)
    RETURNING id
  `;
  return rows[0]!.id;
}

let filmSeq = 0;

export async function makeFilm(
  sql: postgres.Sql,
  overrides: { title?: string; releaseDate?: string } = {},
): Promise<string> {
  filmSeq += 1;
  const tmdbId = 900000 + filmSeq;
  const title = overrides.title ?? `Test Film ${filmSeq}`;
  const rows = await sql<{ id: string }[]>`
    INSERT INTO films (tmdb_id, title, slug, release_date)
    VALUES (${tmdbId}, ${title}, ${`${tmdbId}-test-film`},
            ${overrides.releaseDate ?? "2020-01-01"}::date)
    RETURNING id
  `;
  return rows[0]!.id;
}
