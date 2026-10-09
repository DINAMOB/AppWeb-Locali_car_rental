import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES, sniffUploadType, validateUpload } from "./uploads";

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
const ascii = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const WEBP = ascii("RIFF\0\0\0\0WEBPVP8 ");
const PDF = ascii("%PDF-1.7");

describe("sniffUploadType", () => {
  it("recognises accepted formats from their magic bytes", () => {
    expect(sniffUploadType(JPEG)).toBe("image/jpeg");
    expect(sniffUploadType(PNG)).toBe("image/png");
    expect(sniffUploadType(WEBP)).toBe("image/webp");
    expect(sniffUploadType(PDF)).toBe("application/pdf");
  });

  it("rejects anything else, whatever its name", () => {
    expect(sniffUploadType(ascii("MZ\x90\0"))).toBeNull(); // Windows executable
    expect(sniffUploadType(ascii("<svg xmlns"))).toBeNull(); // SVG can carry scripts
    expect(sniffUploadType(ascii("RIFF\0\0\0\0WAVE"))).toBeNull();
  });
});

describe("validateUpload", () => {
  it("accepts a valid file and returns its real type", () => {
    expect(validateUpload(PNG, 1000)).toEqual({ ok: true, type: "image/png" });
  });

  it("rejects empty and oversized files", () => {
    expect(validateUpload(PNG, 0)).toEqual({ ok: false, error: "empty" });
    expect(validateUpload(PNG, MAX_UPLOAD_BYTES + 1)).toEqual({ ok: false, error: "tooLarge" });
  });
});
