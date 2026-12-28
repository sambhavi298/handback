import type { RequestHandler } from "express";
import { HttpError } from "./errors.ts";

// Answers with a clear message if a request takes too long. It must be shorter than
// the browser's own wait, so people see the message instead of a hang.
export function timeLimit(ms: number, uploadMs: number): RequestHandler {
  return (req, res, next) => {
    const isUpload = req.method === "POST" && req.path === "/api/items";
    const timer = setTimeout(() => {
      if (!res.headersSent) next(new HttpError(503, "This is taking too long. Please try again."));
    }, isUpload ? uploadMs : ms);
    res.on("close", () => clearTimeout(timer));
    next();
  };
}
