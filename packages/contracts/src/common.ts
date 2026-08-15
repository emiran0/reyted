import { z } from "zod";

/** ISO 8601 UTC instant. */
export const timestampSchema = z.string().datetime({ offset: false });

/** A calendar fact, never an instant (CLAUDE.md invariant 10). */
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

export const uuidSchema = z.string().uuid();

export const usernameSchema = z
  .string()
  .min(3)
  .max(20)
  .regex(/^[a-z0-9_]+$/, "lowercase letters, digits and underscores only");

export const profileVisibilitySchema = z.enum(["public", "private"]);
export const collectionVisibilitySchema = z.enum(["public", "unlisted", "private"]);

/**
 * The embedded film reference. A film appearing anywhere in a response body is
 * always exactly this shape — never a bare id (API.md § Response shape rules).
 * Note the absence of any TMDB score: `tmdb_popularity` is a ranking input and
 * must never appear here (CLAUDE.md invariant 6).
 */
export const filmRefSchema = z.object({
  id: uuidSchema,
  tmdb_id: z.number().int(),
  slug: z.string(),
  title: z.string(),
  year: z.number().int().nullable(),
  poster_path: z.string().nullable(),
  runtime_minutes: z.number().int().nullable(),
});
export type FilmRef = z.infer<typeof filmRefSchema>;

/** The embedded user reference (API.md § Response shape rules). */
export const userRefSchema = z.object({
  id: uuidSchema,
  username: usernameSchema,
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
});
export type UserRef = z.infer<typeof userRefSchema>;
