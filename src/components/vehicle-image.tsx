import Image from "next/image";
import { LABEL } from "./ui";

/**
 * Vehicle photo in a fixed frame (16:10 by default), or a drawn car when there is no photo
 * yet. Decorative (alt=""): the brand and model are always written next to it.
 * Local photos must live under /vehicles/ (images.localPatterns in next.config.ts).
 */
export function VehicleImage({
  src,
  sizes,
  priority = false,
  label,
  wide = false,
}: {
  src: string | null;
  /** Rendered width, so the browser downloads the right size, e.g. "(min-width: 640px) 50vw, 100vw". */
  sizes: string;
  priority?: boolean;
  /** Category, set on the top-left corner of the photo. */
  label?: string;
  /** 3:2 frame, for the vehicle page. */
  wide?: boolean;
}) {
  return (
    <div
      className={`bg-surface rounded-card relative w-full overflow-hidden border ${wide ? "aspect-3/2" : "aspect-16/10"}`}
    >
      {src ? (
        <Image
          src={src}
          alt=""
          fill
          sizes={sizes}
          priority={priority}
          // Slight zoom when the card (.group) is hovered: transform only, no layout.
          className="ease-brand object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.03]"
        />
      ) : (
        <CarDrawing />
      )}
      {label && (
        <span
          className={`${LABEL} bg-selected text-selected-foreground pointer-events-none absolute top-0 left-0 z-10 px-3 py-2`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

function CarDrawing() {
  return (
    <svg
      viewBox="0 0 200 125"
      className="absolute inset-0 m-auto h-3/4 w-3/4"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="fill-primary"
        d="M18 84V70q2-9 16-11l26-3 22-21q6-6 15-6h38q10 0 17 8l14 17 15 3q11 2 11 12v15z"
      />
      <path className="fill-background" d="M86 41 68 56h44V41zM120 41v15h40l-11-12q-3-3-7-3z" />
      <circle className="fill-foreground" cx="56" cy="86" r="15" />
      <circle className="fill-foreground" cx="150" cy="86" r="15" />
      <circle className="fill-background" cx="56" cy="86" r="6" />
      <circle className="fill-background" cx="150" cy="86" r="6" />
    </svg>
  );
}
