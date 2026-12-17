import "server-only";
import type { PdfFile } from "./build";

// HTTP answer carrying a generated PDF (staff routes, D61). Personal documents: never cached,
// not even by the browser.

export function pdfResponse(file: PdfFile, download: boolean): Response {
  // ASCII fallback for old clients, the exact name in filename* (RFC 6266).
  const ascii = file.filename
    .normalize("NFD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/"/g, "");
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(file.content.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
