import { loadConfig } from "./config.ts";
import { createSonarixServer } from "./server.ts";

const config = loadConfig();

if (config.nodeEnv === "production" && !config.sessionSecret) {
  console.error("FATAL: SESSION_SECRET must be set in production.");
  process.exit(1);
}

const instance = await createSonarixServer(config);

instance.server.listen(config.port, config.host, () => {
  console.log(`SONARIX PLAYER API (database-free) listening on http://${config.host}:${config.port}/api/v1`);
  console.log(`Storage provider: ${instance.deps.storage.kind} | Data dir: ${config.dataDir}`);
  if (!config.adminPasswordHash) {
    console.warn("WARNING: ADMIN_PASSWORD_HASH is empty. Run `npm.cmd --workspace=backend run init-admin` privately.");
  }
});

const shutdown = async () => {
  await instance.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
