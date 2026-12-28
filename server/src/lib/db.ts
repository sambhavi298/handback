import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";
import { config } from "../config.ts";
import { HttpError } from "./errors.ts";

const adapter = new PrismaPg({
  connectionString: config.DATABASE_URL,
  max: 10,
  connectionTimeoutMillis: 3000,
  // Postgres itself stops any query after 3 seconds.
  statement_timeout: 3000,
});

// "query" events let a test count how many queries a page makes.
export const db = new PrismaClient({ adapter, log: [{ emit: "event", level: "query" }] });

export type Tx = Prisma.TransactionClient;

// True when the database refused a row because one like it already exists.
export function isDuplicate(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

// Turns a "row is still in use" or "row not found" refusal into a clear message.
export function explainDbError(error: unknown): HttpError | undefined {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return undefined;
  if (error.code === "P2002") return new HttpError(409, "That already exists.");
  if (error.code === "P2003") return new HttpError(409, "That is still in use, so it cannot be removed.");
  if (error.code === "P2025") return new HttpError(404, "We could not find that.");
  return undefined;
}
