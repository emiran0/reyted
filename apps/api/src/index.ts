import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { closeDb } from "./db/client.js";

const env = loadEnv();
const app = await buildApp();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void (async () => {
      app.log.info(`${signal} received, shutting down`);
      await app.close();
      await closeDb();
      process.exit(0);
    })();
  });
}

try {
  await app.listen({ port: env.PORT, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
