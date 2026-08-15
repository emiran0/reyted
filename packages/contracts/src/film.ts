import { z } from "zod";
import { dateSchema, filmRefSchema, uuidSchema } from "./common.js";
import { reythingHistogramSchema, reythingSchema } from "./reything.js";

/**
 * Film payloads. Note what is absent and must stay absent: TMDB's
 * `vote_average`, `vote_count`, and `popularity` (CLAUDE.md invariant 6).
 * Every score here is reyted-native.
 */

export const genreSchema = z.object({
  id: z.number().int(),
  name: z.string(),
});

export const globalReythingSchema = z.object({
  /** One decimal, e.g. 3.8. Null until anyone has rated the film. */
  average: z.number().min(0.5).max(5).nullable(),
  count: z.number().int().nonnegative(),
  /** 10 buckets, index 0 = 0.5 stars ... index 9 = 5.0 stars. */
  histogram: reythingHistogramSchema,
});

export const filmDetailSchema = filmRefSchema.extend({
  original_title: z.string().nullable(),
  release_date: dateSchema.nullable(),
  overview: z.string().nullable(),
  tagline: z.string().nullable(),
  backdrop_path: z.string().nullable(),
  original_language: z.string().nullable(),
  genres: z.array(genreSchema),
  directors: z.array(z.object({ id: uuidSchema, name: z.string(), profile_path: z.string().nullable() })),
  reything: globalReythingSchema,
  stats: z.object({
    watcher_count: z.number().int().nonnegative(),
    record_count: z.number().int().nonnegative(),
    spotlight_count: z.number().int().nonnegative(),
    collection_count: z.number().int().nonnegative(),
  }),
});
export type FilmDetail = z.infer<typeof filmDetailSchema>;

/**
 * The Reyt Panel payload (SPEC §5) — a single call that fully describes the
 * viewer's relationship to a film, so the panel opens without a second fetch.
 */
export const filmViewerStateSchema = z.object({
  film_id: uuidSchema,
  is_watched: z.boolean(),
  in_watchlist: z.boolean(),
  rating: reythingSchema.nullable(),
  record_count: z.number().int().nonnegative(),
  last_recorded_on: dateSchema.nullable(),
  in_spotlight: z.boolean(),
  collection_ids: z.array(uuidSchema),
});
export type FilmViewerState = z.infer<typeof filmViewerStateSchema>;
