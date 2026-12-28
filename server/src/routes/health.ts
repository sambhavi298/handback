import { Router } from "express";
import { db } from "../lib/db.ts";

export const healthRoutes = Router();

// The host calls this to check the server and the database.
// Redis is left out on purpose: the site still works without it.
healthRoutes.get("/health/ready", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: "ok", version: process.env.RENDER_GIT_COMMIT ?? "local" });
  } catch {
    res.status(503).json({ status: "database unavailable" });
  }
});
