import { describe, expect, it } from "vitest";
import {
  reythingSchema,
  ratingHalfSchema,
  toRatingHalf,
  toReything,
  toRatingHalfNullable,
  toReythingNullable,
} from "./reything.js";

describe("the rating boundary (CLAUDE.md invariant 2)", () => {
  it("round-trips every legal Reything", () => {
    for (let half = 1; half <= 10; half++) {
      const wire = toReything(half);
      expect(wire).toBe(half / 2);
      expect(toRatingHalf(wire)).toBe(half);
    }
  });

  it("accepts only 0.5 increments on the wire", () => {
    expect(reythingSchema.safeParse(3.5).success).toBe(true);
    expect(reythingSchema.safeParse(3.7).success).toBe(false);
    expect(reythingSchema.safeParse(0).success).toBe(false);
    expect(reythingSchema.safeParse(5.5).success).toBe(false);
  });

  it("rejects out-of-range stored values", () => {
    expect(ratingHalfSchema.safeParse(0).success).toBe(false);
    expect(ratingHalfSchema.safeParse(11).success).toBe(false);
    expect(ratingHalfSchema.safeParse(5.5).success).toBe(false);
  });

  it("never produces a float for storage", () => {
    for (let half = 1; half <= 10; half++) {
      expect(Number.isInteger(toRatingHalf(half / 2))).toBe(true);
    }
  });

  it("refuses to convert an illegal wire value rather than rounding it in", () => {
    expect(() => toRatingHalf(3.7)).toThrow();
    expect(() => toRatingHalf(0)).toThrow();
    expect(() => toRatingHalf(6)).toThrow();
  });

  it("passes null through both directions", () => {
    expect(toRatingHalfNullable(null)).toBeNull();
    expect(toRatingHalfNullable(undefined)).toBeNull();
    expect(toReythingNullable(null)).toBeNull();
    expect(toReythingNullable(7)).toBe(3.5);
  });
});
