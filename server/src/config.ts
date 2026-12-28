import { z } from "zod";

// Every setting the server reads, checked once at start-up.
// The defaults only suit local development. .env.example explains each one.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3000),
  PUBLIC_URL: z.url().default("http://localhost:5173"),
  // How many proxies sit in front of the server. Decides which address we trust as the visitor's.
  TRUST_PROXY: z.coerce.number().default(0),
  LOG_LEVEL: z.string().default("info"),
  DATABASE_URL: z.string().default("postgresql://handback:handback@localhost:55432/handback"),
  REDIS_URL: z.string().default("redis://localhost:16379"),
  CACHE_ENABLED: z.stringbool().default(true),

  // Photos go to R2 when these are set, and to a local folder when they are not.
  R2_ENDPOINT: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  PHOTO_DIR: z.string().default("./.data/photos"),

  // Emails are sent when these are set. Otherwise they are printed in the terminal.
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Handback <onboarding@resend.dev>"),
});

// An empty value in a settings screen means "not set".
const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ""));

export const config = schema.parse(env);

if (config.NODE_ENV === "production") {
  for (const name of ["DATABASE_URL", "REDIS_URL", "PUBLIC_URL"]) {
    if (!env[name]) throw new Error(`${name} must be set in production`);
  }
}
