// Paper documents scanned at the agency (D35: vehicle papers; D40: a partner's order form;
// src/server/scans.ts, DocumentScanner): rules per kind,
// the maths that straightens a photo taken at an angle, and the PDF that gathers the pages.
// Pure: runs in the browser (scanner), on the server and in tests. No dependency.

import { sniffUploadType } from "@/lib/uploads";
import type { AdminPermission } from "@/server/roles";

/**
 * The kinds staff can still add: vehicle papers (D35), the after-sales partner's order form of a
 * courtesy car (D40), the driver's licence and identity document photographed at booking time
 * (optional, kept one year after the rental, D41). Older kinds in the database are purged.
 */
export const SCAN_KINDS = [
  "SUPPLIER_INVOICE",
  "VEHICLE_DOCUMENT",
  "SERVICE_ORDER",
  "DRIVER_LICENSE",
  "IDENTITY_DOCUMENT",
] as const;
export type ScanKind = (typeof SCAN_KINDS)[number];

/** Back-office right needed to add, open or delete each kind. */
export const SCAN_PERMISSION: Record<ScanKind, AdminPermission> = {
  SUPPLIER_INVOICE: "FLEET",
  VEHICLE_DOCUMENT: "FLEET",
  SERVICE_ORDER: "BOOKINGS",
  DRIVER_LICENSE: "BOOKINGS",
  IDENTITY_DOCUMENT: "BOOKINGS",
};

/** What each kind is attached to (same rule as the ScannedDocument_link_matches_kind check). */
export const SCAN_TARGET: Record<ScanKind, "vehicle" | "booking"> = {
  SUPPLIER_INVOICE: "vehicle",
  VEHICLE_DOCUMENT: "vehicle",
  SERVICE_ORDER: "booking",
  DRIVER_LICENSE: "booking",
  IDENTITY_DOCUMENT: "booking",
};

/** A contract or an invoice rarely has more; a licence has two sides. */
export const MAX_SCAN_PAGES = 12;
/** Under the Server Action limit (16 MB, next.config.ts) with room for the other fields. */
export const MAX_SCAN_BYTES = 15 * 1024 * 1024;
/** Longest side of a straightened page: about 200 dpi on A4, readable and light. */
export const SCAN_MAX_SIDE = 2000;
/** Supplier and invoice reference typed by staff. */
export const MAX_SCAN_LABEL = 120;

export const isScanKind = (v: unknown): v is ScanKind =>
  typeof v === "string" && (SCAN_KINDS as readonly string[]).includes(v);

// --- Checking a scan sent to the server ----------------------------------------------------------

/**
 * What a PDF must not contain to be stored and shown inline to staff: scripts, actions run on
 * opening, launched programs, attached files, and compressed object streams (which could hide
 * them). The scanner never writes any of these.
 */
const ACTIVE_CONTENT = /\/(JavaScript|JS|OpenAction|AA|Launch|EmbeddedFile|RichMedia|XFA|ObjStm)\b/;

/**
 * The PDF's structure: its text with the stream data cut out. Image data (JPEG) is random bytes
 * where "/AA" or "/Type /Page" turn up by chance; only the structure says what the file does.
 * Each stream must state its exact /Length, as buildImagePdf writes it; null otherwise.
 */
export function pdfStructure(text: string): string | null {
  const parts: string[] = [];
  const keyword = />>\s*stream(?:\r\n|\n)/g;
  let at = 0;
  for (let m = keyword.exec(text); m; m = keyword.exec(text)) {
    const dataStart = m.index + m[0].length;
    const dict = text.slice(Math.max(at, text.lastIndexOf(" obj", m.index)), m.index);
    const length = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
    if (!length) return null;
    const dataEnd = dataStart + Number(length[1]);
    if (!/^(?:\r\n|\n|\r)?endstream/.test(text.slice(dataEnd, dataEnd + 12))) return null;
    parts.push(text.slice(at, dataStart));
    at = dataEnd;
    keyword.lastIndex = dataEnd;
  }
  parts.push(text.slice(at));
  return parts.join("");
}

/** Pages of a PDF's structure: each page object says "/Type /Page" (the tree says "/Pages"). */
export function countPdfPages(structure: string): number {
  return structure.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
}

/** Checks the file is a plain PDF of image pages; returns its page count. */
export function checkScanPdf(
  bytes: Uint8Array,
): { ok: true; pages: number } | { ok: false; error: "invalidFile" | "tooLarge" | "tooManyPages" } {
  if (bytes.length === 0 || sniffUploadType(bytes.subarray(0, 8)) !== "application/pdf") {
    return { ok: false, error: "invalidFile" };
  }
  if (bytes.length > MAX_SCAN_BYTES) return { ok: false, error: "tooLarge" };
  const structure = pdfStructure(new TextDecoder("latin1").decode(bytes));
  if (structure === null || ACTIVE_CONTENT.test(structure)) {
    return { ok: false, error: "invalidFile" };
  }
  const pages = countPdfPages(structure);
  if (pages === 0) return { ok: false, error: "invalidFile" };
  if (pages > MAX_SCAN_PAGES) return { ok: false, error: "tooManyPages" };
  return { ok: true, pages };
}

// --- Straightening ---------------------------------------------------------------------------

export type Point = { x: number; y: number };
/** Corners of the sheet in the photo: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point];

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Size of the straightened page: the sheet's longest edges, capped at SCAN_MAX_SIDE. */
export function straightenedSize(q: Quad): { width: number; height: number } {
  const w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  const h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const scale = Math.min(1, SCAN_MAX_SIDE / Math.max(w, h, 1));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/**
 * Projective transform sending each `from` corner onto the matching `to` corner, as the 8
 * coefficients [a b c d e f g h] of x' = (ax+by+c)/(gx+hy+1), y' = (dx+ey+f)/(gx+hy+1).
 * Null when the corners are degenerate (three in a line).
 */
export function perspectiveTransform(from: Quad, to: Quad): number[] | null {
  const rows: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i];
    const { x: u, y: v } = to[i];
    rows.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u]);
    rows.push([0, 0, 0, x, y, 1, -x * v, -y * v, v]);
  }
  // Gaussian elimination with partial pivoting on the 8 x 9 augmented matrix.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    }
    if (Math.abs(rows[pivot][col]) < 1e-10) return null;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const k = rows[r][col] / rows[col][col];
      for (let c = col; c < 9; c++) rows[r][c] -= k * rows[col][c];
    }
  }
  return rows.map((r, i) => r[8] / r[i]);
}

export function applyTransform(t: number[], p: Point): Point {
  const d = t[6] * p.x + t[7] * p.y + 1;
  return { x: (t[0] * p.x + t[1] * p.y + t[2]) / d, y: (t[3] * p.x + t[4] * p.y + t[5]) / d };
}

/** Corners proposed before staff adjust them: a margin inside the photo. */
export function defaultQuad(width: number, height: number, margin = 0.06): Quad {
  const mx = width * margin;
  const my = height * margin;
  return [
    { x: mx, y: my },
    { x: width - mx, y: my },
    { x: width - mx, y: height - my },
    { x: mx, y: height - my },
  ];
}

/**
 * Contrast stretch of a scanned page: the darkest 1 % becomes black, the lightest 1 % white
 * (paper grey from the room light turns white, ink gets darker). `luma` is a 256-bin histogram.
 * Returns the [low, high] levels to stretch between.
 */
export function contrastLevels(luma: ArrayLike<number>, total: number): [number, number] {
  const cut = total * 0.01;
  let low = 0;
  for (let acc = 0; low < 255 && acc + luma[low] <= cut; low++) acc += luma[low];
  let high = 255;
  for (let acc = 0; high > 0 && acc + luma[high] <= cut; high--) acc += luma[high];
  // A blank or uniform page: leave it as it is.
  return high - low < 32 ? [0, 255] : [low, high];
}

// --- PDF -----------------------------------------------------------------------------------

export type PdfPage = { jpeg: Uint8Array; width: number; height: number };

/** A4 width in PDF points: each page is shown at this width, height in proportion. */
const PAGE_WIDTH_PT = 595;

/**
 * One PDF with one JPEG image per page (DCTDecode: the JPEG bytes go in as they are). Written
 * by hand: a dozen objects and a cross-reference table, no library to load on the phone.
 */
export function buildImagePdf(pages: PdfPage[]): Uint8Array {
  if (pages.length === 0) throw new Error("A PDF needs at least one page");
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (n: number, body: string | (string | Uint8Array)[]) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    for (const part of Array.isArray(body) ? body : [body]) push(part);
    push("\nendobj\n");
  };

  // %PDF header, then a comment with bytes above 127 so tools treat the file as binary.
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  // 1: catalog, 2: page tree, then 3 objects per page (page, content, image).
  const pageIds = pages.map((_, i) => 3 + i * 3);
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(
    2,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  );
  pages.forEach((page, i) => {
    const id = pageIds[i];
    const w = PAGE_WIDTH_PT;
    const h = Math.round((PAGE_WIDTH_PT * page.height) / page.width);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`,
    );
    object(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    object(id + 2, [
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
      "\nendstream",
    ]);
  });

  const count = 3 + pages.length * 3;
  const xref = length;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
