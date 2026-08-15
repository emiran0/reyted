import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { loadEnv } from "./config/env.js";
import { getDb, type Database } from "./db/client.js";
import { registerErrorHandler } from "./plugins/error-handler.js";
import { healthRoutes } from "./routes/health.js";

declare module "fastify" {
  interface FastifyInstance {
    db: Database;
  }
}

export const API_PREFIX = "/api/v1";

export interface BuildAppOptions {
  db?: Database;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const env = loadEnv();

  const app = Fastify({
    logger: { level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL },
    trustProxy: true,
  });

  app.decorate("db", options.db ?? getDb().db);

  registerErrorHandler(app);

  await app.register(cors, {
    origin: env.NODE_ENV === "production" ? [env.WEB_ORIGIN] : true,
    credentials: true,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    global: false,
    max: 300,
    timeWindow: "1 minute",
  });

  // Everything mounts under /api/v1 — the web client is one API consumer among
  // future many, and no route may bypass it (CLAUDE.md § What this is).
  await app.register(healthRoutes, { prefix: API_PREFIX });

  return app;
}
