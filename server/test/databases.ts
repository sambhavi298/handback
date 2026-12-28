// Tests use their own databases, never the one you develop with. Worker 1 gets handback_test_1, and so on.
const POSTGRES = process.env.TEST_POSTGRES ?? "postgresql://handback:handback@localhost:55432";
const REDIS = process.env.TEST_REDIS ?? "redis://localhost:16379";

export const databaseUrl = (worker: string | number) => `${POSTGRES}/handback_test_${worker}`;
export const redisUrl = (worker: string | number) => `${REDIS}/${worker}`;
