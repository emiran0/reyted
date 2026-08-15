import { isNull, and, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/**
 * Soft-deleted rows must be filtered in every query (CLAUDE.md § Conventions).
 * Prefer these helpers over remembering `deleted_at IS NULL` by hand.
 */

type SoftDeletable = { deletedAt: PgColumn };

/** `alive(records)` -> `records.deleted_at IS NULL` */
export function alive(table: SoftDeletable): SQL {
  return isNull(table.deletedAt);
}

/** `whereAlive(records, eq(...), eq(...))` -> all conditions AND deleted_at IS NULL */
export function whereAlive(table: SoftDeletable, ...conditions: (SQL | undefined)[]): SQL {
  const clause = and(alive(table), ...conditions);
  // `and()` only returns undefined when every argument is undefined, and
  // alive() never is.
  return clause as SQL;
}
