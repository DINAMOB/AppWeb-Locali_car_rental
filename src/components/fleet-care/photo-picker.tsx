"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { LABEL } from "@/components/ui";
import { MAX_INSPECTION_PHOTOS } from "@/lib/uploads";

/** File button of every photo input: outlined, 44 px tall (used in a car park, on a phone). */
export const FILE_INPUT =
  "block w-full text-sm file:mr-3 file:min-h-11 file:rounded-control file:border file:border-field file:bg-field-background file:px-4 file:font-medium file:text-foreground";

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
  // The photos in the input, each with its preview URL (blob:).
  const [previews, setPreviews] = useState<{ file: File; url: string }[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const shown = useRef(previews);
  useEffect(() => {
    shown.current = previews;
  }, [previews]);

  // Free the preview URLs when the form goes (a removed one is freed at once).
  useEffect(() => () => shown.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  /** The input holds exactly these files. */
  const putBack = (files: File[]) => {
    const list = new DataTransfer();
    files.forEach((f) => list.items.add(f));
    if (input.current) input.current.files = list.files;
  };

  /** The little cross: that photo leaves the input and the previews. */
  const remove = (url: string) => {
    const left = previews.filter((p) => p.url !== url);
    URL.revokeObjectURL(url);
    putBack(left.map((p) => p.file));
    setPreviews(left);
  };

  // React resets the form after a successful action: drop the previews with it.
  useEffect(() => {
    const form = input.current?.form;
    const clear = () => {
      shown.current.forEach((p) => URL.revokeObjectURL(p.url));
      setPreviews([]);
    };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  const onChange = async () => {
    const el = input.current;
    if (!el?.files) return;
    const files = [...el.files];
    previews.forEach((p) => URL.revokeObjectURL(p.url));
    setTooMany(files.length > MAX_INSPECTION_PHOTOS);
    if (files.length > MAX_INSPECTION_PHOTOS) {
      el.value = "";
      setPreviews([]);
      return;
    }
    onBusy(true);
    try {
      // One after the other: decoding several 10 MB photos at once can kill a phone tab.
      const small: File[] = [];
      for (const file of files) small.push(await shrink(file));
      putBack(small);
      setPreviews(small.map((file) => ({ file, url: URL.createObjectURL(file) })));
    } catch {
      // Older browsers cannot rewrite the input: the originals are sent, the server checks them.
      setPreviews([]);
    } finally {
      onBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <label className="block">
        <span className={`${LABEL} text-muted mb-1 block`}>
          {t("photos", { max: MAX_INSPECTION_PHOTOS })}
        </span>
        <input
          ref={input}
          type="file"
          name="photos"
          accept="image/jpeg,image/png,image/webp,image/*"
          multiple
          onChange={onChange}
          className={FILE_INPUT}
        />
      </label>
      {tooMany && (
        <p role="alert" className="text-danger text-sm">
          {t("errors.tooManyPhotos", { max: MAX_INSPECTION_PHOTOS })}
        </p>
      )}
      <p aria-live="polite" className="text-muted text-sm empty:hidden">
        {previews.length > 0 ? t("photosReady", { count: previews.length }) : null}
      </p>
      {previews.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {previews.map(({ url }, i) => (
            <li key={url} className="relative">
              {/* Local preview (blob: URL): next/image cannot optimise it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="rounded-control size-16 object-cover" />
              <RemoveCross label={t("removePhoto", { n: i + 1 })} onClick={() => remove(url)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Little cross on the corner of a preview: takes that picture out before sending. */
export function RemoveCross({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="bg-background text-foreground shadow-card absolute -top-2 -right-2 inline-flex size-7 items-center justify-center rounded-full border text-base leading-none"
    >
      <span aria-hidden="true">×</span>
    </button>
  );
}
