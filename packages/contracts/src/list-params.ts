import { z } from "zod";
import { paginationQuerySchema } from "./pagination.js";
import { dateSchema } from "./common.js";
import { reythingSchema } from "./reything.js";

/** Rating filter bounds arrive as querystring text; still 0.5-step decimals. */
const reythingBound = z.coerce.number().pipe(reythingSchema);

/**
 * The shared sort/filter vocabulary (SPEC §8, API.md § Shared list params).
 * Every list endpoint accepts these — extend here, not per-route.
 */

export const SORT_FIELDS = [
  "added",
  "watched_date",
  "year",
  "title",
  "my_rating",
  "global_rating",
  "runtime",
  "popularity",
] as const;
export const sortFieldSchema = z.enum(SORT_FIELDS);
export type SortField = z.infer<typeof sortFieldSchema>;

export const sortOrderSchema = z.enum(["asc", "desc"]);
export type SortOrder = z.infer<typeof sortOrderSchema>;

/** Repeatable querystring values arrive as a string or an array of strings. */
const csvArray = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess(
    (v) =>
      v === undefined
        ? undefined
        : Array.isArray(v)
          ? v.flatMap((s) => String(s).split(","))
          : String(v).split(","),
    z.array(item),
  );

export const listParamsSchema = paginationQuerySchema.extend({
  sort: sortFieldSchema.default("added"),
  order: sortOrderSchema.default("desc"),

  genre: csvArray(z.coerce.number().int()).optional(),
  decade: z.coerce.number().int().min(1870).max(2100).optional(),
  year_from: z.coerce.number().int().min(1870).max(2100).optional(),
  year_to: z.coerce.number().int().min(1870).max(2100).optional(),

  /** Wire values: decimals 0.5–5.0. Converted to half-stars at the boundary. */
  rating_from: reythingBound.optional(),
  rating_to: reythingBound.optional(),
  unrated: z.coerce.boolean().optional(),

  has_review: z.coerce.boolean().optional(),
  rewatch: z.coerce.boolean().optional(),
  watched_year: z.coerce.number().int().min(1870).max(2100).optional(),
  watched_from: dateSchema.optional(),
  watched_to: dateSchema.optional(),

  runtime_min: z.coerce.number().int().min(0).optional(),
  runtime_max: z.coerce.number().int().min(0).optional(),

  language: z.string().length(2).optional(),
  director: z.string().optional(),
});
export type ListParams = z.infer<typeof listParamsSchema>;
