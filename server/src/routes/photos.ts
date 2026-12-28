import { Router } from "express";
import { HttpError } from "../lib/errors.ts";
import { storage } from "../lib/storage.ts";

export const photoRoutes = Router();

const NAME = /^[0-9a-f-]{36}-(card|full)\.webp$/;

// Photo names are random and never reused, so browsers can keep a copy for a year.
photoRoutes.get("/photos/:name", async (req, res) => {
  const name = req.params.name;
  const file = NAME.test(name) ? await storage.get(name) : null;
  if (!file) throw new HttpError(404, "We could not find that photo.");
  res.set("Cache-Control", "public, max-age=31536000, immutable").type("webp").send(file);
});
