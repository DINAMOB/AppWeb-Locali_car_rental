import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { env } from "@/lib/env";

/**
 * Private photo storage: a bucket of any S3-compatible provider (S3_BUCKET), or else a folder on
 * the server's disk (STORAGE_DIR). Env only, no provider name in code. Objects are never public:
 * the app reads them back and serves them after an access check (src/app/api/photos/[id]/route.ts).
 */

/** The disk folder when photos are kept on the server (no bucket configured). */
function diskRoot(): string | null {
  return !env.S3_BUCKET && env.STORAGE_DIR ? resolve(env.STORAGE_DIR) : null;
}

/**
 * File of a key under the folder. Keys are made by the app ("photos/2026-11/<uuid>.jpg"), but
 * one that could leave the folder ("..", absolute, odd characters) is refused all the same.
 */
function diskPath(root: string, key: string): string {
  const parts = key.split("/");
  if (!/^[A-Za-z0-9._/-]+$/.test(key) || parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error("[storage] invalid key");
  }
  const file = resolve(root, key);
  if (!file.startsWith(root + sep)) throw new Error("[storage] invalid key");
  return file;
}

const isMissing = (e: unknown) =>
  e instanceof Error && (e as NodeJS.ErrnoException).code === "ENOENT";
let client: S3Client | undefined;

function getClient(): { s3: S3Client; bucket: string } {
  if (!env.S3_BUCKET) throw new StorageUnavailableError();
  client ??= new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials:
      env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
        : undefined, // provider's default chain (instance role…)
  });
  return { s3: client, bucket: env.S3_BUCKET };
}

/** No bucket configured, or the provider is unreachable. */
export class StorageUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("Photo storage is not available.", { cause });
  }
}

export function isStorageConfigured(): boolean {
  return Boolean(env.S3_BUCKET || env.STORAGE_DIR);
}

export async function putObject(key: string, body: Uint8Array, contentType: string) {
  const root = diskRoot();
  if (root) {
    const file = diskPath(root, key);
    try {
      await mkdir(dirname(file), { recursive: true });
      // Written aside then renamed: a reader never sees half a photo.
      await writeFile(`${file}.part`, body);
      await rename(`${file}.part`, file);
    } catch (e) {
      throw new StorageUnavailableError(e);
    }
    return;
  }
  const { s3, bucket } = getClient();
  try {
    await s3.send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }),
    );
  } catch (e) {
    throw new StorageUnavailableError(e);
  }
}

/** Object body as a web stream, or null when the key does not exist. */
export async function getObject(
  key: string,
): Promise<{ body: ReadableStream; contentType?: string; size?: number } | null> {
  const root = diskRoot();
  if (root) {
    const file = diskPath(root, key);
    try {
      const { size } = await stat(file);
      // The callers set the type themselves (database row, or the name's extension).
      return { body: Readable.toWeb(createReadStream(file)) as ReadableStream, size };
    } catch (e) {
      if (isMissing(e)) return null;
      throw new StorageUnavailableError(e);
    }
  }
  const { s3, bucket } = getClient();
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!res.Body) return null;
    return {
      body: res.Body.transformToWebStream(),
      contentType: res.ContentType,
      size: res.ContentLength,
    };
  } catch (e) {
    if (e instanceof Error && e.name === "NoSuchKey") return null;
    throw new StorageUnavailableError(e);
  }
}

/**
 * Deletes for good (data retention): throws if the request fails or if S3 reports any key it
 * could not delete, so the caller keeps its database rows and retries on the next run instead
 * of leaving orphan photos in the bucket. At most 1000 keys per call (S3 limit).
 */
export async function deleteObjectsOrThrow(keys: string[]) {
  if (keys.length === 0) return;
  const root = diskRoot();
  if (root) {
    // force: an already missing file is fine; any other failure throws (caller retries).
    for (const key of keys) await rm(diskPath(root, key), { force: true });
    return;
  }
  const { s3, bucket } = getClient();
  const { Errors } = await s3.send(
    new DeleteObjectsCommand({
      Bucket: bucket,
      Delete: { Objects: keys.map((Key) => ({ Key })) },
    }),
  );
  if (Errors?.length) {
    throw new Error(
      `[storage] ${Errors.length} of ${keys.length} objects not deleted (${Errors[0].Code})`,
    );
  }
}

/** Best effort: used to clean up after a failed save. Errors are logged, not thrown. */
export async function deleteObjects(keys: string[]) {
  if (keys.length === 0) return;
  try {
    if (diskRoot()) return await deleteObjectsOrThrow(keys);
    const { s3, bucket } = getClient();
    // S3 takes at most 1000 keys per call.
    for (let i = 0; i < keys.length; i += 1000) {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })) },
        }),
      );
    }
  } catch (e) {
    console.error("[storage] cleanup failed:", e instanceof Error ? e.message : e);
  }
}
