import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectsCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { config } from "../config.ts";

type Storage = {
  put(key: string, body: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(keys: string[]): Promise<void>;
};

// Every call to R2 gives up after 10 seconds.
const limit = () => ({ abortSignal: AbortSignal.timeout(10_000) });

function r2Storage(bucket: string): Storage {
  const client = new S3Client({
    region: "auto",
    endpoint: config.R2_ENDPOINT,
    credentials: { accessKeyId: config.R2_ACCESS_KEY_ID!, secretAccessKey: config.R2_SECRET_ACCESS_KEY! },
  });
  return {
    async put(key, body) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: "image/webp" }), limit());
    },
    async get(key) {
      try {
        const file = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), limit());
        return Buffer.from(await file.Body!.transformToByteArray());
      } catch (error) {
        if (error instanceof NoSuchKey) return null;
        throw error;
      }
    },
    async remove(keys) {
      if (!keys.length) return;
      await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys.map((Key) => ({ Key })) } }), limit());
    },
  };
}

function folderStorage(folder: string): Storage {
  return {
    async put(key, body) {
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, key), body);
    },
    get: (key) => readFile(path.join(folder, key)).catch(() => null),
    async remove(keys) {
      await Promise.all(keys.map((key) => rm(path.join(folder, key), { force: true })));
    },
  };
}

export const storage = config.R2_BUCKET ? r2Storage(config.R2_BUCKET) : folderStorage(config.PHOTO_DIR);
