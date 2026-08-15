import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async () => ({ status: "ok" }));

  app.get("/health/db", async () => {
    const rows = await app.db.execute<{ migrations: number }>(
      sql`SELECT count(*)::int AS migrations FROM schema_migrations`,
    );
    return { status: "ok", migrations: rows[0]?.migrations ?? 0 };
  });
}
