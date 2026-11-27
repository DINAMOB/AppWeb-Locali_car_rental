"use client";

import { useTranslations } from "next-intl";
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import type { ScanActionState } from "@/app/[locale]/admin/scans/actions";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import {
  applyTransform,
  buildImagePdf,
  contrastLevels,
  defaultQuad,
  MAX_SCAN_BYTES,
  MAX_SCAN_LABEL,
  MAX_SCAN_PAGES,
  perspectiveTransform,
  straightenedSize,
  type Quad,
} from "@/lib/document-scan";

// Scans a paper document at the counter, on the phone or tablet: a photo per page, staff place
// the four corners of the sheet, the page is straightened and cleaned, the pages become one
// PDF sent to the Server Action. Everything happens in the browser: no image leaves the device
// except the final PDF, sent to Locali's own storage.

/** Photo read at most at this size: enough for 200 dpi pages, safe for phone memory. */
const SOURCE_MAX_SIDE = 2400;
const CORNERS = ["topLeft", "topRight", "bottomRight", "bottomLeft"] as const;

type Page = { jpeg: Uint8Array; width: number; height: number; url: string };
type Editing = { canvas: HTMLCanvasElement; url: string; quad: Quad };

async function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // the browser applies the photo's EXIF orientation
    const scale = Math.min(1, SOURCE_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Straightens the sheet inside `quad` (bilinear sampling), then stretches its contrast. */
async function straighten(source: HTMLCanvasElement, quad: Quad, enhance: boolean) {
  const { width, height } = straightenedSize(quad);
  const page: Quad = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const t = perspectiveTransform(page, quad);
  if (!t) return null;
  const sw = source.width;
  const sh = source.height;
  const src = source.getContext("2d")!.getImageData(0, 0, sw, sh).data;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const out = ctx.createImageData(width, height);
  const dst = out.data;
  const luma = new Uint32Array(256);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = applyTransform(t, { x: x + 0.5, y: y + 0.5 });
      const fx = Math.min(Math.max(p.x - 0.5, 0), sw - 1.001);
      const fy = Math.min(Math.max(p.y - 0.5, 0), sh - 1.001);
      const x0 = fx | 0;
      const y0 = fy | 0;
      const ax = fx - x0;
      const ay = fy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = src[i00 + c] * (1 - ax) + src[i10 + c] * ax;
        const bottom = src[i01 + c] * (1 - ax) + src[i11 + c] * ax;
        dst[o + c] = top * (1 - ay) + bottom * ay;
      }
      dst[o + 3] = 255;
      luma[(dst[o] * 77 + dst[o + 1] * 150 + dst[o + 2] * 29) >> 8]++;
    }
  }

  if (enhance) {
    const [low, high] = contrastLevels(luma, width * height);
    const k = 255 / (high - low);
    for (let i = 0; i < dst.length; i += 4) {
      for (let c = 0; c < 3; c++) dst[i + c] = (dst[i + c] - low) * k; // clamped by the array
    }
  }
  ctx.putImageData(out, 0, 0);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
  if (!blob) return null;
  return {
    jpeg: new Uint8Array(await blob.arrayBuffer()),
    width,
    height,
    url: URL.createObjectURL(blob),
  };
}

export function DocumentScanner({
  action,
  withLabel = false,
}: {
  /** saveScanAction bound to the kind and the customer, booking or vehicle. */
  action: (prev: ScanActionState, formData: FormData) => Promise<ScanActionState>;
  /** Supplier invoice: a short description (supplier, invoice number). */
  withLabel?: boolean;
}) {
  const t = useTranslations("Scans");
  const uid = useId();
  const photoInput = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [enhance, setEnhance] = useState(true);
  const [label, setLabel] = useState("");
  const [working, setWorking] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [state, submit, saving] = useActionState(action, {});

  // Saved: start a new document. The previews' memory is given back.
  const savedCount = state.saved ?? 0;
  const [handledSaves, setHandledSaves] = useState(0);
  if (savedCount !== handledSaves) {
    setHandledSaves(savedCount);
    pages.forEach((p) => URL.revokeObjectURL(p.url));
    setPages([]);
    setLabel("");
  }
  // The photo being framed: its preview's memory is given back when it changes or is done.
  useEffect(() => {
    if (!editing) return;
    const { url } = editing;
    return () => URL.revokeObjectURL(url);
  }, [editing?.url]); // eslint-disable-line react-hooks/exhaustive-deps -- the url is the resource

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setLocalError(null);
    setWorking(true);
    try {
      const canvas = await loadPhoto(file);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("unreadable");
      setEditing({
        canvas,
        url: URL.createObjectURL(blob),
        quad: defaultQuad(canvas.width, canvas.height),
      });
    } catch {
      setLocalError(t("errors.imageUnreadable"));
    } finally {
      setWorking(false);
      if (photoInput.current) photoInput.current.value = "";
    }
  }

  const moveCorner = (i: number, x: number, y: number) =>
    setEditing((e) => {
      if (!e) return e;
      const quad = [...e.quad] as Quad;
      quad[i] = {
        x: Math.min(Math.max(x, 0), e.canvas.width),
        y: Math.min(Math.max(y, 0), e.canvas.height),
      };
      return { ...e, quad };
    });

  function onDrag(i: number, ev: PointerEvent<HTMLButtonElement>) {
    if (!editing || !frame.current || !ev.currentTarget.hasPointerCapture(ev.pointerId)) return;
    const box = frame.current.getBoundingClientRect();
    moveCorner(
      i,
      ((ev.clientX - box.left) / box.width) * editing.canvas.width,
      ((ev.clientY - box.top) / box.height) * editing.canvas.height,
    );
  }

  function onCornerKey(i: number, ev: KeyboardEvent<HTMLButtonElement>) {
    if (!editing) return;
    const step =
      (ev.shiftKey ? 0.05 : 0.01) * Math.max(editing.canvas.width, editing.canvas.height);
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[ev.key];
    if (!move) return;
    ev.preventDefault();
    moveCorner(i, editing.quad[i].x + move[0], editing.quad[i].y + move[1]);
  }

  async function confirmPage() {
    if (!editing) return;
    setWorking(true);
    setLocalError(null);
    // Lets the "working" text paint before the heavy loop.
    await new Promise((r) => setTimeout(r, 30));
    const page = await straighten(editing.canvas, editing.quad, enhance);
    setWorking(false);
    if (!page) {
      setLocalError(t("errors.cornersInvalid"));
      return;
    }
    setPages((p) => [...p, page]);
    setEditing(null);
  }

  function save() {
    const pdf = buildImagePdf(pages);
    if (pdf.length > MAX_SCAN_BYTES) {
      setLocalError(t("errors.tooLarge"));
      return;
    }
    setLocalError(null);
    const data = new FormData();
    data.set("file", new Blob([pdf as BlobPart], { type: "application/pdf" }), "scan.pdf");
    if (withLabel) data.set("label", label);
    startTransition(() => submit(data));
  }

  const busy = working || saving;
  const error = localError ?? (state.error ? t(`errors.${state.error}`) : null);

  return (
    <div className="space-y-4">
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => onPhoto(e.target.files?.[0])}
      />

      {editing ? (
        <div className="space-y-3">
          <p id={`${uid}-help`} className="text-muted text-sm">
            {t("cornersHelp")}
          </p>
          {/* Padding: a corner handle on the photo's edge stays whole and easy to grab. */}
          <div className="mx-auto max-w-xl p-6">
            <div
              ref={frame}
              className="relative touch-none select-none"
              style={{ aspectRatio: `${editing.canvas.width} / ${editing.canvas.height}` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a local photo (blob:) being framed */}
              <img
                src={editing.url}
                alt=""
                className="rounded-control block size-full border"
                draggable={false}
              />
              <svg
                aria-hidden="true"
                className="absolute inset-0 size-full"
                viewBox={`0 0 ${editing.canvas.width} ${editing.canvas.height}`}
                preserveAspectRatio="none"
              >
                <polygon
                  points={editing.quad.map((p) => `${p.x},${p.y}`).join(" ")}
                  className="fill-accent/15 stroke-accent"
                  strokeWidth={Math.max(editing.canvas.width, editing.canvas.height) / 250}
                />
              </svg>
              {editing.quad.map((p, i) => (
                <button
                  key={CORNERS[i]}
                  type="button"
                  aria-label={t(`corners.${CORNERS[i]}`)}
                  aria-describedby={`${uid}-help`}
                  onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                  onPointerMove={(e) => onDrag(i, e)}
                  onKeyDown={(e) => onCornerKey(i, e)}
                  // A ring, not a disc: the sheet's corner stays visible under the finger.
                  className="border-accent absolute size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-4 shadow-[0_0_0_2px_var(--color-inverse-foreground),inset_0_0_0_2px_var(--color-inverse-foreground)]"
                  style={{
                    left: `${(p.x / editing.canvas.width) * 100}%`,
                    top: `${(p.y / editing.canvas.height) * 100}%`,
                  }}
                />
              ))}
            </div>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={enhance}
              onChange={(e) => setEnhance(e.target.checked)}
              className="size-6 shrink-0"
            />
            {t("enhance")}
          </label>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={confirmPage} disabled={busy} className={BUTTON_PRIMARY}>
              {working ? t("processing") : t("confirmPage")}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              disabled={busy}
              className={BUTTON_SECONDARY}
            >
              {t("cancelPage")}
            </button>
          </div>
        </div>
      ) : (
        <>
          {pages.length > 0 && (
            <ol className="flex flex-wrap gap-3" aria-label={t("pagesLabel")}>
              {pages.map((p, i) => (
                <li key={p.url} className="w-28 space-y-1 text-center text-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preview (blob:) */}
                  <img
                    src={p.url}
                    alt={t("pageN", { n: i + 1 })}
                    className="rounded-control w-full border"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(p.url);
                      setPages((all) => all.filter((x) => x !== p));
                    }}
                    disabled={busy}
                    className="text-danger min-h-11 underline"
                  >
                    {t("removePage", { n: i + 1 })}
                  </button>
                </li>
              ))}
            </ol>
          )}
          {withLabel && pages.length > 0 && (
            <label className="block max-w-md space-y-1 text-sm">
              <span className="font-medium">{t("labelField")}</span>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={MAX_SCAN_LABEL}
                className="border-field bg-field-background rounded-control w-full border px-3 py-2"
              />
              <span className="text-muted block text-xs">{t("labelHint")}</span>
            </label>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => photoInput.current?.click()}
              disabled={busy || pages.length >= MAX_SCAN_PAGES}
              className={pages.length === 0 ? BUTTON_PRIMARY : BUTTON_SECONDARY}
            >
              {working ? t("processing") : pages.length === 0 ? t("start") : t("addPage")}
            </button>
            {pages.length > 0 && (
              <button type="button" onClick={save} disabled={busy} className={BUTTON_PRIMARY}>
                {saving ? t("saving") : t("save", { count: pages.length })}
              </button>
            )}
          </div>
        </>
      )}

      <div aria-live="polite" className="text-sm">
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : (
          savedCount > 0 &&
          !saving &&
          pages.length === 0 &&
          !editing && <p className="font-medium">{t("saved")}</p>
        )}
      </div>
    </div>
  );
}
