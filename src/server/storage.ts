import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { env } from "@/lib/env";

/**
 * Private photo bucket, any S3-compatible provider (env only, no provider name in code).
 * Objects are never public: the app reads them back and serves them after an access check
 * (src/app/api/photos/[id]/route.ts).
 */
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
  return Boolean(env.S3_BUCKET);
}

export async function putObject(key: string, body: Uint8Array, contentType: string) {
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

/** Best effort: used to clean up after a failed save. Errors are logged, not thrown. */
export async function deleteObjects(keys: string[]) {
  if (keys.length === 0) return;
  try {
    const { s3, bucket } = getClient();
    await s3.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })) },
      }),
    );
  } catch (e) {
    console.error("[storage] cleanup failed:", e instanceof Error ? e.message : e);
  }
}
