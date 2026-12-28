// Loaded before everything else (see the start command), so it can watch the other libraries.
// It records the steps of each request: Express, Postgres and Redis. Photo steps are added in photos.ts.
import { register } from "node:module";
import { ExpressInstrumentation, ExpressLayerType } from "@opentelemetry/instrumentation-express";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { PrismaInstrumentation } from "@prisma/instrumentation";

// The address to send to comes from the standard OTEL_ settings. Without one, tracing stays off.
if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || process.env.OTEL_TRACES_EXPORTER) {
  process.env.OTEL_SERVICE_NAME ??= "handback";
  process.env.OTEL_METRICS_EXPORTER ??= "otlp";
  process.env.OTEL_LOGS_EXPORTER ??= "none";
  // Use the current names and seconds for request times.
  process.env.OTEL_SEMCONV_STABILITY_OPT_IN ??= "http";
  register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);

  const sdk = new NodeSDK({
    instrumentations: [
      new HttpInstrumentation({ ignoreIncomingRequestHook: (req) => req.url === "/health/ready" }),
      // Keep the routes and leave out every small middleware step, which only adds noise.
      new ExpressInstrumentation({ ignoreLayersType: [ExpressLayerType.MIDDLEWARE] }),
      new IORedisInstrumentation({ dbStatementSerializer: (command) => command }), // the command name only, never its values
      new PrismaInstrumentation(),
    ],
  });
  sdk.start();
  process.on("SIGTERM", () => void sdk.shutdown().catch(() => {}));
}
