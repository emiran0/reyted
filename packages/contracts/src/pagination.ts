import { z } from "zod";

/** Cursor pagination everywhere. No OFFSET, anywhere, ever (SPEC §14). */

export const DEFAULT_PAGE_LIMIT = 24;
export const MAX_PAGE_LIMIT = 100;

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
  cursor: z.string().optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/**
 * List responses carry `next_cursor` and never a total — totals over a full set
 * are expensive, so where one is genuinely needed it comes from a denormalized
 * counter instead (API.md § Response shape rules).
 */
export function pageSchema<T extends z.ZodTypeAny>(item: T) {
  return z.object({
    data: z.array(item),
    next_cursor: z.string().nullable(),
  });
}

export type Page<T> = { data: T[]; next_cursor: string | null };
