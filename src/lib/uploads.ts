// Rules for files sent by users (licence scans, inspection photos).
// Pure functions: usable in Server Actions, route handlers and tests.

/** An identity document has no reason to weigh more. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Beyond this, an inspection becomes an album and phone uploads drag on. */
export const MAX_INSPECTION_PHOTOS = 8;

export type UploadType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export const EXTENSIONS: Record<UploadType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/**
 * Detects the real type from the first bytes. The browser-declared type is
 * not trusted: renaming malware.exe to permis.jpg must not get it stored.
 */
export function sniffUploadType(head: Uint8Array): UploadType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((b, j) => head[i + j] === b);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(0, 0x25, 0x50, 0x44, 0x46)) return "application/pdf"; // %PDF
  return null;
}

export type UploadError = "unsupportedType" | "tooLarge" | "empty";

/** Returns the detected type, or the translation key of the error to show. */
export function validateUpload(
  head: Uint8Array,
  size: number,
): { ok: true; type: UploadType } | { ok: false; error: UploadError } {
  if (size === 0) return { ok: false, error: "empty" };
  if (size > MAX_UPLOAD_BYTES) return { ok: false, error: "tooLarge" };
  const type = sniffUploadType(head);
  return type ? { ok: true, type } : { ok: false, error: "unsupportedType" };
}
