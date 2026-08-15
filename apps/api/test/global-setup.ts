/**
 * Creates (or recreates) the test database and applies every migration once
 * per run. Tests execute against a real Postgres — the constraints are the
 * design, and a mock cannot enforce them (CLAUDE.md § Testing expectations).
 */
import postgres from "postgres";

process.env.NODE_ENV = "test";

export default async function setup(): Promise<void> {
  const { loadEnv, databaseUrl } = await import("../src/config/env.js");
  const env = loadEnv();

  const testUrl = databaseUrl(env);
  const parsed = new URL(testUrl);
  const dbName = parsed.pathname.slice(1);
  if (!dbName) throw new Error("TEST_DATABASE_URL has no database name");
  if (testUrl === env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL must not point at the development database");
  }

  const adminUrl = new URL(testUrl);
  adminUrl.pathname = "/postgres";
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await admin.unsafe(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end({ timeout: 5 });
  }

  const { migrate } = await import("../src/db/migrate.js");
  await migrate(testUrl, () => {});
}
