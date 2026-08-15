import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ERROR_CODES, ERROR_STATUS, errorResponseSchema } from "./errors.js";
import { filmDetailSchema, filmViewerStateSchema } from "./film.js";
import { filmRefSchema, userRefSchema } from "./common.js";
import { listParamsSchema } from "./list-params.js";
import { paginationQuerySchema } from "./pagination.js";
import { createRecordSchema } from "./record.js";

/** Walk a schema and collect every property name it can ever emit. */
function keysOf(schema: z.ZodTypeAny, seen = new Set<z.ZodTypeAny>()): string[] {
  if (seen.has(schema)) return [];
  seen.add(schema);
  const def = schema._def as { typeName?: string; innerType?: z.ZodTypeAny; type?: z.ZodTypeAny };
  if (schema instanceof z.ZodObject) {
    return Object.entries(schema.shape as Record<string, z.ZodTypeAny>).flatMap(([key, value]) => [
      key,
      ...keysOf(value, seen),
    ]);
  }
  if (def.innerType) return keysOf(def.innerType, seen);
  if (schema instanceof z.ZodArray) return keysOf(schema.element as z.ZodTypeAny, seen);
  return [];
}

describe("invariant 6 — no TMDB scores, ever", () => {
  const forbidden = ["tmdb_popularity", "popularity", "vote_average", "vote_count", "popularity_score"];

  for (const [name, schema] of Object.entries({ filmRefSchema, filmDetailSchema, filmViewerStateSchema })) {
    it(`${name} exposes no TMDB score field`, () => {
      const keys = keysOf(schema);
      expect(keys.filter((k) => forbidden.includes(k))).toEqual([]);
    });
  }
});

describe("response shape rules (API.md)", () => {
  it("pins the embedded film reference", () => {
    expect(Object.keys(filmRefSchema.shape).sort()).toEqual(
      ["id", "poster_path", "runtime_minutes", "slug", "title", "tmdb_id", "year"].sort(),
    );
  });

  it("pins the embedded user reference", () => {
    expect(Object.keys(userRefSchema.shape).sort()).toEqual(
      ["avatar_url", "display_name", "id", "username"].sort(),
    );
  });

  it("gives every error code an HTTP status", () => {
    for (const code of ERROR_CODES) expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
  });

  it("rejects an error body carrying an unenumerated code", () => {
    expect(errorResponseSchema.safeParse({ error: { code: "OOPS", message: "x" } }).success).toBe(false);
    expect(
      errorResponseSchema.safeParse({ error: { code: "RECORDS_EXIST", message: "x" } }).success,
    ).toBe(true);
  });
});

describe("shared list params", () => {
  it("defaults to cursor pagination with a bounded limit", () => {
    expect(paginationQuerySchema.parse({})).toEqual({ limit: 24, cursor: undefined });
    expect(paginationQuerySchema.safeParse({ limit: 1000 }).success).toBe(false);
  });

  it("has no offset parameter anywhere", () => {
    expect(keysOf(listParamsSchema)).not.toContain("offset");
  });

  it("parses repeated genre values from a querystring", () => {
    expect(listParamsSchema.parse({ genre: "18,53" }).genre).toEqual([18, 53]);
    expect(listParamsSchema.parse({ genre: ["18", "53"] }).genre).toEqual([18, 53]);
  });

  it("takes rating filters as wire decimals and rejects off-step values", () => {
    expect(listParamsSchema.parse({ rating_from: "3.5" }).rating_from).toBe(3.5);
    expect(listParamsSchema.safeParse({ rating_from: "3.7" }).success).toBe(false);
  });
});

describe("Records", () => {
  it("accepts a Record with no Reything (SPEC §16.5)", () => {
    const parsed = createRecordSchema.parse({
      film_id: "00000000-0000-4000-8000-000000000000",
      watched_on: "2026-08-15",
      review_text: "no rating, just thoughts",
    });
    expect(parsed.rating).toBeUndefined();
  });

  it("rejects a watched_on that is a timestamp rather than a calendar date", () => {
    const input = {
      film_id: "00000000-0000-4000-8000-000000000000",
      watched_on: "2026-08-15T12:00:00Z",
    };
    expect(createRecordSchema.safeParse(input).success).toBe(false);
  });

  it("rejects an off-step rating", () => {
    const input = {
      film_id: "00000000-0000-4000-8000-000000000000",
      watched_on: "2026-08-15",
      rating: 4.2,
    };
    expect(createRecordSchema.safeParse(input).success).toBe(false);
  });
});
