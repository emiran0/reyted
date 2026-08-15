/**
 * Drops and recreates the public schema, then re-runs every migration.
 * Refuses to touch a production database.
 */
import path from "node:path";
import postgres from "postgres";
import { databaseUrl, loadEnv } from "../config/env.js";
import { migrate } from "./migrate.js";

export async function resetDatabase(url: string = databaseUrl(), log = console.log): Promise<void> {
  if (loadEnv().NODE_ENV === "production") {
    throw new Error("refusing to reset the database with NODE_ENV=production");
  }
  const sql = postgres(url, { max: 1 });
  try {
    await sql.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    log("dropped public schema");
  } finally {
    await sql.end({ timeout: 5 });
  }
  await migrate(url, log);
}

const isMain = process.argv[1] && import.meta.url === `file://${path.resolve(process.argv[1])}`;
if (isMain) {
  resetDatabase().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
