"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";

/** The photo of VehicleImage, or `fallback` when the file cannot be loaded (deleted, storage down). */
export function VehiclePhoto({
  src,
  sizes,
  priority,
  fallback,
}: {
  src: string;
  sizes: string;
  priority: boolean;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return fallback;
  return (
    <Image
      src={src}
      alt=""
      fill
      sizes={sizes}
      priority={priority}
      onError={() => setFailed(src)}
      // It may have failed before React was there to hear it.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(src);
      }}
      // Slight zoom when the card (.group) is hovered: transform only, no layout.
      className="ease-brand object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.03]"
    />
  );
}
