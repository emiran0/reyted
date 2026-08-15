import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrl, loadEnv } from "../config/env.js";
import * as schema from "./schema.js";

export type Database = PostgresJsDatabase<typeof schema>;

export function createDb(url: string = databaseUrl()): { sql: postgres.Sql; db: Database } {
  const sql = postgres(url, {
    max: loadEnv().NODE_ENV === "test" ? 4 : 10,
    // Dates come back as strings; a DATE is a calendar fact and must never be
    // turned into a Date object and shifted by the process timezone.
    types: {
      date: {
        to: 1082,
        from: [1082],
        serialize: (v: string) => v,
        parse: (v: string) => v,
      },
    },
  });
  return { sql, db: drizzle(sql, { schema }) };
}

let singleton: { sql: postgres.Sql; db: Database } | null = null;

export function getDb(): { sql: postgres.Sql; db: Database } {
  if (!singleton) singleton = createDb();
  return singleton;
}

export async function closeDb(): Promise<void> {
  if (singleton) {
    await singleton.sql.end({ timeout: 5 });
    singleton = null;
  }
}
