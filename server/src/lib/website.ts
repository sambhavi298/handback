import { existsSync } from "node:fs";
import path from "node:path";
import express, { Router } from "express";

// Serves the built React site. The build already made a .br (Brotli) copy of each text file,
// so the server only has to pick it.
export function website(folder: string) {
  const router = Router();
  const index = path.join(folder, "index.html");

  router.use("/assets", (req, res, next) => {
    const file = path.join(folder, "assets", path.basename(req.path));
    res.set("Vary", "Accept-Encoding");
    if (req.acceptsEncodings("br") && existsSync(`${file}.br`)) {
      res.set("Content-Encoding", "br").type(path.extname(req.path));
      req.url += ".br"; // express.static keeps the type set above
    }
    next();
  });
  // Asset names change whenever their content does, so browsers can keep them for a year.
  router.use("/assets", express.static(path.join(folder, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
  router.use(express.static(folder, { index: false, maxAge: "1h" }));

  // Every other address is a page of the React app.
  router.get("/{*page}", (_req, res) => {
    res.set("Cache-Control", "no-cache").sendFile(index);
  });
  return router;
}
