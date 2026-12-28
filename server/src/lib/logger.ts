import { randomUUID } from "node:crypto";
import { isSpanContextValid, trace } from "@opentelemetry/api";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import type { Request, Response } from "express";
import { config } from "../config.ts";

export const logger = pino({
  level: config.LOG_LEVEL,
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  // A second safety net. We never log bodies or headers on purpose.
  redact: {
    paths: ["password", "cookie", "hiddenDetail", "proof", "token"].flatMap((key) => [key, `*.${key}`]),
    remove: true,
  },
  // Adds the trace ID, so a slow log line leads straight to its trace.
  mixin() {
    const span = trace.getActiveSpan()?.spanContext();
    return span && isSpanContextValid(span) ? { traceId: span.traceId } : {};
  },
});

const describe = (req: Request, res: Response) => ({
  requestId: req.id,
  userId: req.user?.id,
  method: req.method,
  // The path without the query: a search or a reset link should not end up in the logs.
  route: req.originalUrl?.split("?")[0],
  status: res.statusCode,
});

// One JSON line per request. It lists exactly what is logged, so private data cannot slip in.
export function requestLogger(destination = logger) {
  return pinoHttp<Request, Response>({
    logger: destination,
    genReqId: (_req, res) => {
      const id = randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    serializers: { req: () => undefined, res: () => undefined, err: () => undefined },
    customAttributeKeys: { responseTime: "durationMs" },
    customLogLevel: (_req, res, error) =>
      error || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
    customSuccessMessage: () => "request",
    customErrorMessage: () => "request",
    customSuccessObject: (req, res, extra) => ({ ...describe(req, res), ...extra }),
    customErrorObject: (req, res, _error, extra) => ({ ...describe(req, res), durationMs: extra.durationMs }),
    autoLogging: { ignore: (req) => req.url === "/health/ready" },
  });
}
