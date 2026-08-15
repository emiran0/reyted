/**
 * Migration runner for the hand-written SQL in db/migrations.
 *
 * Deliberately not drizzle-kit: the SQL files are the source of truth for the
 * data model (constraints, partial indexes, deferrable uniques and the
 * collaborator-cap trigger are all things a schema generator would flatten).
 * Each file runs once, inside a transaction, recorded in schema_migrations.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import postgres from "postgres";
import { databaseUrl } from "../config/env.js";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../db/migrations",
);

export async function migrate(url: string = databaseUrl(), log = console.log): Promise<string[]> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const applied: string[] = [];
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name        TEXT PRIMARY KEY,
        checksum    TEXT NOT NULL,
        applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;

    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
    const rows = await sql<{ name: string; checksum: string }[]>`
      SELECT name, checksum FROM schema_migrations
    `;
    const seen = new Map(rows.map((r) => [r.name, r.checksum]));

    for (const file of files) {
      const body = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      const checksum = createHash("sha256").update(body).digest("hex");
      const previous = seen.get(file);

      if (previous !== undefined) {
        if (previous !== checksum) {
          throw new Error(
            `Migration ${file} has been edited after it was applied. ` +
              `Write a new migration instead of changing an applied one.`,
          );
        }
        continue;
      }

      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`INSERT INTO schema_migrations (name, checksum) VALUES (${file}, ${checksum})`;
      });
      applied.push(file);
      log(`applied ${file}`);
    }

    if (applied.length === 0) log("no pending migrations");
    return applied;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const isMain = process.argv[1] && import.meta.url === `file://${path.resolve(process.argv[1])}`;
if (isMain) {
  migrate().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
