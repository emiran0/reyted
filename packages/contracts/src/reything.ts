import { z } from "zod";

/**
 * THE rating boundary (CLAUDE.md invariant 2, SPEC §14).
 *
 * Storage:  INTEGER half-stars, 1..10.
 * The wire: decimals 0.5..5.0 in 0.5 steps.
 *
 * These four functions are the only place the two representations meet.
 * Nothing else in the codebase may multiply or divide a rating by 2.
 */

export const REYTHING_MIN_HALF = 1;
export const REYTHING_MAX_HALF = 10;

/** A Reything as the API speaks it: 0.5 .. 5.0 in 0.5 increments. */
export const reythingSchema = z
  .number()
  .min(0.5)
  .max(5)
  .refine((v) => Number.isInteger(v * 2), {
    message: "Reything must be in 0.5 increments",
  });

/** A Reything as the DB stores it: integer half-stars 1 .. 10. */
export const ratingHalfSchema = z
  .number()
  .int()
  .min(REYTHING_MIN_HALF)
  .max(REYTHING_MAX_HALF);

/**
 * Wire decimal -> stored half-stars.
 * Validates the input first: an off-step value like 3.7 is a bad request, not
 * something to quietly round to the nearest half-star.
 */
export function toRatingHalf(reything: number): number {
  return ratingHalfSchema.parse(reythingSchema.parse(reything) * 2);
}

/** Stored half-stars -> wire decimal. */
export function toReything(ratingHalf: number): number {
  return ratingHalfSchema.parse(ratingHalf) / 2;
}

export function toRatingHalfNullable(reything: number | null | undefined): number | null {
  return reything === null || reything === undefined ? null : toRatingHalf(reything);
}

export function toReythingNullable(ratingHalf: number | null | undefined): number | null {
  return ratingHalf === null || ratingHalf === undefined ? null : toReything(ratingHalf);
}

/**
 * The 10-bucket distribution histogram shown on a film page (SPEC §6),
 * index 0 = 0.5 stars ... index 9 = 5.0 stars.
 */
export const reythingHistogramSchema = z.array(z.number().int().nonnegative()).length(10);
export type ReythingHistogram = z.infer<typeof reythingHistogramSchema>;
