import { customType } from "drizzle-orm/pg-core";

/** Case-insensitive text, used for username and email (see 0001_init.sql). */
export const citext = customType<{ data: string }>({
  dataType: () => "citext",
});

export const inet = customType<{ data: string }>({
  dataType: () => "inet",
});

/**
 * A plain calendar DATE, kept as a `YYYY-MM-DD` string end to end.
 * Never parsed into a Date and never timezone-converted — a watch date is a
 * calendar fact (CLAUDE.md invariant 10).
 */
export const calendarDate = customType<{ data: string; driverData: string }>({
  dataType: () => "date",
  fromDriver: (value) => String(value),
  toDriver: (value) => value,
});
