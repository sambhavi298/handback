import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { scheduleCleanUp } from "./jobs/cleanup.ts";
import { db } from "./lib/db.ts";
import { logger } from "./lib/logger.ts";
import { redis, waitForRedis } from "./lib/redis.ts";

await waitForRedis();
const cleanUpTimer = scheduleCleanUp();

const server = createApp().listen(config.PORT, (error) => {
  if (error) throw error;
  logger.info({ port: config.PORT }, "server started");
});

// On a deploy the host sends SIGTERM. Finish the open requests, then leave.
process.on("SIGTERM", () => {
  clearInterval(cleanUpTimer);
  server.close(async () => {
    await db.$disconnect();
    redis.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 25_000).unref();
});
