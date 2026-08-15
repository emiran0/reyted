import { describe, expect, it, afterAll } from "vitest";
import { databaseUrl } from "../src/config/env.js";
import { migrate } from "../src/db/migrate.js";
import { connect } from "./helpers.js";

const { sql } = connect();

afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe("migration runner", () => {
  it("is a no-op once every migration has been applied", async () => {
    const applied = await migrate(databaseUrl(), () => {});
    expect(applied).toEqual([]);
  });

  it("records every migration file it ran", async () => {
    const rows = await sql<{ name: string; checksum: string }[]>`
      SELECT name, checksum FROM schema_migrations ORDER BY name
    `;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.name).toBe("0001_init.sql");
    expect(rows.every((r) => r.checksum.length === 64)).toBe(true);
  });
});

describe("schema drift", () => {
  it("has a table for every table the Drizzle mirror declares", async () => {
    const schema = await import("../src/db/schema.js");
    const declared = new Set<string>();
    for (const value of Object.values(schema)) {
      // Drizzle stores the SQL name behind a well-known symbol on each table.
      const nameSymbol = Object.getOwnPropertySymbols(value ?? {}).find(
        (s) => s.description === "drizzle:Name",
      );
      if (nameSymbol) declared.add((value as Record<symbol, string>)[nameSymbol]!);
    }

    const rows = await sql<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    `;
    const actual = new Set(rows.map((r) => r.tablename));

    expect([...declared].filter((t) => !actual.has(t))).toEqual([]);
    expect([...actual].filter((t) => t !== "schema_migrations" && !declared.has(t))).toEqual([]);
  });

  it("has a column for every column the Drizzle mirror declares", async () => {
    const schema = await import("../src/db/schema.js");
    const rows = await sql<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'
    `;
    const actual = new Map<string, Set<string>>();
    for (const row of rows) {
      if (!actual.has(row.table_name)) actual.set(row.table_name, new Set());
      actual.get(row.table_name)!.add(row.column_name);
    }

    const missing: string[] = [];
    for (const value of Object.values(schema)) {
      const symbols = Object.getOwnPropertySymbols(value ?? {});
      const nameSymbol = symbols.find((s) => s.description === "drizzle:Name");
      const columnsSymbol = symbols.find((s) => s.description === "drizzle:Columns");
      if (!nameSymbol || !columnsSymbol) continue;
      const table = (value as Record<symbol, string>)[nameSymbol]!;
      const columns = (value as Record<symbol, Record<string, { name: string }>>)[columnsSymbol]!;
      for (const column of Object.values(columns)) {
        if (!actual.get(table)?.has(column.name)) missing.push(`${table}.${column.name}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
