import { randomUUID } from "node:crypto";
import { trace } from "@opentelemetry/api";
import sharp from "sharp";
import { HttpError } from "./errors.ts";
import { storage } from "./storage.ts";

// Keep sharp's memory use small: the free server has 512 MB in total.
sharp.cache(false);
sharp.concurrency(1);

const tracer = trace.getTracer("handback");
const MAX_PIXELS = 50_000_000;
const MAX_CONVERSIONS = 2;
// Effort 1 of 6 takes half the processor time of the usual 4, for files about 6% larger.
const EFFORT = 1;

// At most two photos are converted at a time. The rest wait here for their turn.
let running = 0;
const waiting: (() => void)[] = [];

async function takeTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONVERSIONS) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next(); // hands the turn over, so `running` stays the same
    else running -= 1;
  }
}

export type SavedPhoto = { storageKey: string; width: number; height: number };

export const cardKey = (key: string) => `${key}-card.webp`;
export const fullKey = (key: string) => `${key}-full.webp`;

// Shows up as its own step in a trace, so slow conversions are easy to see.
const toWebp = (file: string) =>
  tracer.startActiveSpan("convert photo", (span) => convert(file).finally(() => span.end()));

async function convert(file: string) {
  try {
    const input = sharp(file, { limitInputPixels: MAX_PIXELS });
    const { format } = await input.metadata();
    if (!["jpeg", "png", "webp"].includes(format ?? "")) throw new Error("wrong type");
    // rotate() applies the phone's "this way up" note. sharp then drops all hidden data,
    // including the GPS location, because we never ask it to keep any.
    const full = await input
      .rotate()
      .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80, effort: EFFORT })
      .toBuffer({ resolveWithObject: true });
    const card = await sharp(full.data).resize({ width: 400, withoutEnlargement: true }).webp({ quality: 75, effort: EFFORT }).toBuffer();
    return { full, card };
  } catch {
    throw new HttpError(400, "We could not read that photo.", { photos: "Use JPEG, PNG or WebP photos." });
  }
}

export function removePhotos(photos: { storageKey: string }[]) {
  return storage.remove(photos.flatMap((photo) => [cardKey(photo.storageKey), fullKey(photo.storageKey)]));
}

// Converts and stores each photo. If one fails, the ones already stored are removed.
export async function savePhotos(files: string[]): Promise<SavedPhoto[]> {
  const saved: SavedPhoto[] = [];
  try {
    for (const file of files) {
      const { full, card } = await takeTurn(() => toWebp(file));
      const storageKey = randomUUID();
      saved.push({ storageKey, width: full.info.width, height: full.info.height });
      await Promise.all([storage.put(fullKey(storageKey), full.data), storage.put(cardKey(storageKey), card)]);
    }
    return saved;
  } catch (error) {
    await removePhotos(saved).catch(() => {});
    throw error;
  }
}
