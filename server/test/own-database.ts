import { databaseUrl, redisUrl } from "./databases.ts";

const worker = process.env.VITEST_POOL_ID ?? "1";
process.env.DATABASE_URL = databaseUrl(worker);
process.env.REDIS_URL = redisUrl(worker);
