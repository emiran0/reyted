import { z } from "zod";
import { dateSchema, filmRefSchema, timestampSchema, uuidSchema, userRefSchema } from "./common.js";
import { reythingSchema } from "./reything.js";

/**
 * A Record is a dated diary entry (SPEC §3). Never "log", "entry" or "diary".
 * Creating one always implies Watched — the API never exposes a way to make a
 * Record without it (CLAUDE.md invariant 1), and there is no rate-without-
 * recording path (SPEC §3.6).
 */

export const REVIEW_MAX_LENGTH = 10_000;

export const createRecordSchema = z.object({
  film_id: uuidSchema,
  watched_on: dateSchema,
  /** Optional: a Record with a date and a review but no Reything is valid. */
  rating: reythingSchema.nullish(),
  review_text: z.string().max(REVIEW_MAX_LENGTH).nullish(),
  contains_spoilers: z.boolean().default(false),
  is_rewatch: z.boolean().default(false),
});
export type CreateRecordInput = z.infer<typeof createRecordSchema>;

export const updateRecordSchema = createRecordSchema
  .omit({ film_id: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "no fields to update" });
export type UpdateRecordInput = z.infer<typeof updateRecordSchema>;

export const recordSchema = z.object({
  id: uuidSchema,
  user: userRefSchema,
  film: filmRefSchema,
  watched_on: dateSchema,
  rating: reythingSchema.nullable(),
  review_text: z.string().nullable(),
  contains_spoilers: z.boolean(),
  is_rewatch: z.boolean(),
  like_count: z.number().int().nonnegative(),
  comment_count: z.number().int().nonnegative(),
  liked_by_me: z.boolean().optional(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});
export type Record = z.infer<typeof recordSchema>;
