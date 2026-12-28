import express from "express";

// Builds the app without starting it, so tests can use it without a real port.
export function createApp() {
  const app = express();

  // Do not tell visitors which framework the server uses.
  app.disable("x-powered-by");

  // The host calls this to check that the server is up.
  // The database check is added in the database block.
  app.get("/health/ready", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ status: "ok" });
  });

  return app;
}
