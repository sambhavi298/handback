import path from "node:path";
import compression from "compression";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import helmet from "helmet";
import { MulterError } from "multer";
import { ZodError } from "zod";
import { config } from "./config.ts";
import { explainDbError } from "./lib/db.ts";
import { HttpError } from "./lib/errors.ts";
import { logger, requestLogger } from "./lib/logger.ts";
import { TooManyRequests } from "./lib/rate-limit.ts";
import { loadUser } from "./lib/sessions.ts";
import { timeLimit } from "./lib/timeout.ts";
import { website } from "./lib/website.ts";
import { adminRoutes } from "./routes/admin.ts";
import { authRoutes } from "./routes/auth.ts";
import { deskRoutes } from "./routes/desk.ts";
import { healthRoutes } from "./routes/health.ts";
import { itemRoutes } from "./routes/items.ts";
import { meRoutes } from "./routes/me.ts";
import { photoRoutes } from "./routes/photos.ts";

const CLIENT = path.join(import.meta.dirname, "../../client/dist");

// SameSite cookies already stop other sites from acting as a logged-in person. This is a second check.
const sameSiteOnly: RequestHandler = (req, _res, next) => {
  const isRead = req.method === "GET" || req.method === "HEAD";
  if (!isRead && req.headers["sec-fetch-site"] === "cross-site") throw new HttpError(403, "This request came from another site.");
  next();
};

// Turns any error into { error, fields? }. Unexpected errors are logged and never shown.
function explain(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof ZodError) {
    const fields = Object.fromEntries(error.issues.map((issue) => [issue.path.join("."), issue.message]));
    return new HttpError(400, "Please check the form.", fields);
  }
  if (error instanceof MulterError) {
    const message = error.code === "LIMIT_FILE_SIZE" ? "Each photo can be at most 8 MB." : "You can add up to 3 photos.";
    return new HttpError(400, "We could not take those photos.", { photos: message });
  }
  const known = explainDbError(error);
  if (known) return known;
  const status = (error as { status?: number }).status;
  if (status && status >= 400 && status < 500) return new HttpError(status, "We could not read that request.");
  return new HttpError(500, "Something went wrong on our side. Please try again.");
}

const handleError: ErrorRequestHandler = (error, req, res, _next) => {
  const shown = explain(error);
  if (shown.status === 500) logger.error({ requestId: req.id, reason: error?.message, stack: error?.stack }, "unexpected error");
  if (res.headersSent) return;
  if (shown instanceof TooManyRequests) res.set("Retry-After", String(shown.retryAfter));
  res.status(shown.status).json({ error: shown.message, fields: shown.fields });
};

// Builds the app without starting it, so tests can use it without a real port.
export function createApp({ log = logger, requestMs = 8000, uploadMs = 25_000, clientDir = CLIENT } = {}) {
  const app = express();
  app.set("trust proxy", config.TRUST_PROXY);
  app.use(requestLogger(log));
  app.use(helmet({ contentSecurityPolicy: { directives: { "img-src": ["'self'", "blob:", "data:"], "upgrade-insecure-requests": null } } }));
  app.use(healthRoutes);
  app.use(photoRoutes);
  app.use(compression());

  const api = express.Router();
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  api.use(sameSiteOnly, express.json({ limit: "20kb" }), loadUser);
  api.use("/auth", authRoutes);
  api.use("/me", meRoutes);
  api.use("/desk", deskRoutes);
  api.use("/admin", adminRoutes);
  api.use(itemRoutes);
  api.use(() => {
    throw new HttpError(404, "There is nothing at this address.");
  });
  app.use(timeLimit(requestMs, uploadMs));
  app.use("/api", api);

  app.use(website(clientDir));
  app.use(handleError);
  return app;
}
