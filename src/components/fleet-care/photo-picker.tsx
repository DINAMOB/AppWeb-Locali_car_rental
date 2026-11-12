"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { MAX_INSPECTION_PHOTOS } from "@/lib/uploads";

/** Longest side after resizing: enough to read a scratch, ~300 KB instead of 4-10 MB. */
const MAX_SIDE = 1600;

/** Phone photo -> JPEG of at most MAX_SIDE px. Falls back to the original if the browser cannot decode it. */
export async function shrink(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/**
 * File input for up to MAX_INSPECTION_PHOTOS photos. Pictures are shrunk in the browser and
 * put back into the input, so the form submits the small versions (Server Actions cap the
 * request size). The server still checks every file. `onBusy` lets the form wait.
 */
export function PhotoPicker({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const t = useTranslations("FleetCare");
  const input = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [tooMany, setTooMany] = useState(false);

  // Free the preview URLs when they change or the form goes.
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  // React resets the form after a successful action: drop the previews with it.
  useEffect(() => {
    const form = input.current?.form;
    const clear = () => setPreviews([]);
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  const onChange = async () => {
    const el = input.current;
    if (!el?.files) return;
    const files = [...el.files];
    setTooMany(files.length > MAX_INSPECTION_PHOTOS);
    if (files.length > MAX_INSPECTION_PHOTOS) {
      el.value = "";
      setPreviews([]);
      return;
    }
    onBusy(true);
    const small = await Promise.all(files.map(shrink));
    const list = new DataTransfer();
    small.forEach((f) => list.items.add(f));
    el.files = list.files;
    setPreviews(small.map((f) => URL.createObjectURL(f)));
    onBusy(false);
  };

  return (
    <div className="space-y-2">
      <label className="block">
        <span className="text-muted mb-1 block text-xs font-medium tracking-[0.14em] uppercase">
          {t("photos", { max: MAX_INSPECTION_PHOTOS })}
        </span>
        <input
          ref={input}
          type="file"
          name="photos"
          accept="image/jpeg,image/png,image/webp,image/*"
          multiple
          onChange={onChange}
          className="file:bg-surface file:rounded-control block w-full text-sm file:mr-3 file:border-0 file:px-4 file:py-2 file:font-medium"
        />
      </label>
      {tooMany && (
        <p role="alert" className="text-danger text-sm">
          {t("errors.tooManyPhotos", { max: MAX_INSPECTION_PHOTOS })}
        </p>
      )}
      {previews.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {previews.map((url) => (
            <li key={url}>
              {/* Local preview (blob: URL): next/image cannot optimise it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="rounded-control size-16 object-cover" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
