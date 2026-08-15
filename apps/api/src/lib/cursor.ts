import { validationError } from "./errors.js";

/**
 * Opaque keyset cursors. Cursor pagination everywhere, no OFFSET (SPEC §14).
 *
 * A cursor carries the sort key of the last row on the page plus its id as a
 * tie-breaker, so the next page is a `WHERE (key, id) < (...)` seek.
 */
export type Cursor<T extends Record<string, unknown> = Record<string, unknown>> = T;

export function encodeCursor(value: Cursor): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeCursor<T extends Record<string, unknown>>(cursor: string): T {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("cursor is not an object");
    }
    return parsed as T;
  } catch {
    throw validationError("Invalid cursor");
  }
}

/**
 * Fetch `limit + 1` rows, then call this: it trims the extra row and derives
 * `next_cursor` from the last row that survives.
 */
export function toPage<Row>(
  rows: Row[],
  limit: number,
  cursorOf: (row: Row) => Cursor,
): { data: Row[]; next_cursor: string | null } {
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  const last = data.at(-1);
  return {
    data,
    next_cursor: hasMore && last !== undefined ? encodeCursor(cursorOf(last)) : null,
  };
}
