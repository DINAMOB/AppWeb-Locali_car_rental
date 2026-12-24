"use client";

import { useRef, useState } from "react";
import { Field } from "@/components/field";
import { BUTTON_SECONDARY, FIELD_CONTROL } from "@/components/ui";
import { buildImagePdf, checkScanPdf } from "@/lib/document-scan";
import {
  findOrderDetails,
  MAX_ORDER_NUMBER_LENGTH,
  ORDER_SCAN_FIELD,
  ORDER_NUMBER_FIELD,
  PLATE_FIELD,
  readPlate,
  REPAIR_ORDER_FIELD,
} from "@/lib/service-partner";

/** Longest side of the photo: readable for the text recognition, light to send. */
const MAX_SIDE = 2000;

async function photoCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // the browser applies the photo's EXIF orientation
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The text on the photo, read on this device (tesseract.js, files served from /ocr). */
async function readText(canvas: HTMLCanvasElement): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("fra", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr",
    langPath: "/ocr/lang",
    workerBlobURL: false,
  });
  try {
    return (await worker.recognize(canvas)).data.text;
  } finally {
    await worker.terminate();
  }
}

/**
 * The partner's order number and the plate of the customer's car (D40), typed or read from a photo
 * of the order form. The reading is a guess: staff check both fields before saving. The photo goes
 * with the form, as a PDF kept with the booking. The repair-order number is read the same way.
 */
export function OrderScanFields({
  defaults = { orderNumber: "", plate: "", repairOrder: "" },
  required = false,
  labels,
}: {
  defaults?: { orderNumber: string; plate: string; repairOrder: string };
  /** Validating the order: number, plate and repair order needed. Creating a booking: they may come later. */
  required?: boolean;
  labels: {
    orderNumber: string;
    plate: string;
    repairOrder: string;
    scan: string;
    reading: string;
    read: string;
    readFailed: string;
    photo: string;
    imported: string;
    badFile: string;
  };
}) {
  const [orderNumber, setOrderNumber] = useState(defaults.orderNumber);
  const [plate, setPlate] = useState(defaults.plate);
  // Controlled like the others: a form action resets the fields it does not hold in state.
  const [repairOrder, setRepairOrder] = useState(defaults.repairOrder);
  const [status, setStatus] = useState<
    "idle" | "reading" | "read" | "failed" | "imported" | "badFile"
  >("idle");
  const scanInput = useRef<HTMLInputElement>(null);

  /** The hidden file field that travels with the form. */
  function attach(file: File) {
    const files = new DataTransfer();
    files.items.add(file);
    if (scanInput.current) scanInput.current.files = files.files;
  }

  /** A photo (camera or gallery) is read; a PDF is kept as it is, its numbers typed. */
  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.type === "application/pdf") {
      // Same check as the server (plain PDF, no active content, 15 MB): a PDF it would refuse
      // is said now, not lost silently when the booking is saved.
      if (!checkScanPdf(new Uint8Array(await file.arrayBuffer())).ok) return setStatus("badFile");
      attach(new File([file], "order.pdf", { type: "application/pdf" }));
      return setStatus("imported");
    }
    if (!file.type.startsWith("image/")) return setStatus("badFile");
    setStatus("reading");
    try {
      const canvas = await photoCanvas(file);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
      if (!blob) throw new Error("unreadable");
      const pdf = buildImagePdf([
        {
          jpeg: new Uint8Array(await blob.arrayBuffer()),
          width: canvas.width,
          height: canvas.height,
        },
      ]);
      attach(new File([pdf.slice()], "order.pdf", { type: "application/pdf" }));
      const found = findOrderDetails(await readText(canvas));
      if (found.orderNumber) setOrderNumber(found.orderNumber);
      if (found.plate) setPlate(found.plate);
      if (found.repairOrder) setRepairOrder(found.repairOrder);
      setStatus(found.orderNumber || found.plate || found.repairOrder ? "read" : "failed");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {/* The camera straight away, or a file already on the device (photo or PDF). */}
        <label className={`${BUTTON_SECONDARY} cursor-pointer`}>
          {labels.photo}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={status === "reading"}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        <label className={`${BUTTON_SECONDARY} cursor-pointer`}>
          {labels.scan}
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            disabled={status === "reading"}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        <p aria-live="polite" className="text-muted text-sm empty:hidden">
          {status === "reading"
            ? labels.reading
            : status === "read"
              ? labels.read
              : status === "failed"
                ? labels.readFailed
                : status === "imported"
                  ? labels.imported
                  : status === "badFile"
                    ? labels.badFile
                    : null}
        </p>
      </div>
      <input ref={scanInput} type="file" name={ORDER_SCAN_FIELD} hidden tabIndex={-1} />
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <Field label={labels.orderNumber}>
          <input
            name={ORDER_NUMBER_FIELD}
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            required={required}
            maxLength={MAX_ORDER_NUMBER_LENGTH}
            autoComplete="off"
            className={FIELD_CONTROL}
          />
        </Field>
        <Field label={labels.plate}>
          <input
            name={PLATE_FIELD}
            value={plate}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
            onBlur={(e) => setPlate(readPlate(e.target.value) ?? e.target.value)}
            required={required}
            maxLength={15}
            autoComplete="off"
            className={FIELD_CONTROL}
          />
        </Field>
        <Field label={labels.repairOrder}>
          <input
            name={REPAIR_ORDER_FIELD}
            value={repairOrder}
            onChange={(e) => setRepairOrder(e.target.value)}
            required={required}
            maxLength={MAX_ORDER_NUMBER_LENGTH}
            autoComplete="off"
            className={FIELD_CONTROL}
          />
        </Field>
      </div>
    </div>
  );
}
