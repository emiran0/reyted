import { z } from "zod";

/**
 * Stable, machine-readable error codes (API.md § Error codes).
 * Adding a code here is the only way to introduce a new one — the API must
 * never return a bare string or an unenumerated code.
 */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "USERNAME_TAKEN",
  "EMAIL_TAKEN",
  "EMAIL_NOT_VERIFIED",
  "INVALID_CREDENTIALS",
  "TOKEN_EXPIRED",
  "RECORDS_EXIST",
  "ALREADY_WATCHED",
  "SPOTLIGHT_LIMIT",
  "COLLECTION_COLLABORATOR_LIMIT",
  "NOT_COLLABORATOR",
  "BLOCKED",
  "PROFILE_PRIVATE",
  "RATE_LIMITED",
  "TMDB_UNAVAILABLE",
  // Not in API.md's list but needed for any unhandled failure; every response
  // still carries a code from this enum.
  "INTERNAL_ERROR",
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    details: z.record(z.unknown()).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/** Default HTTP status for each code, so handlers don't re-decide it per route. */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  USERNAME_TAKEN: 409,
  EMAIL_TAKEN: 409,
  EMAIL_NOT_VERIFIED: 403,
  INVALID_CREDENTIALS: 401,
  TOKEN_EXPIRED: 401,
  RECORDS_EXIST: 409,
  ALREADY_WATCHED: 409,
  SPOTLIGHT_LIMIT: 409,
  COLLECTION_COLLABORATOR_LIMIT: 409,
  NOT_COLLABORATOR: 403,
  BLOCKED: 403,
  PROFILE_PRIVATE: 403,
  RATE_LIMITED: 429,
  TMDB_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};
