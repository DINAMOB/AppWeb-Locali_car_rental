import Image from "next/image";
import type { VehicleCategory } from "@/lib/rental-search";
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
  kind,
  wide = false,
  bare = false,
}: {
  src: string | null;
  /** Rendered width, so the browser downloads the right size, e.g. "(min-width: 640px) 50vw, 100vw". */
  sizes: string;
  priority?: boolean;
  /** Category, set on the top-left corner of the photo. */
  label?: string;
  /** Category: picks the drawn silhouette when there is no photo. */
  kind?: VehicleCategory;
  /** 3:2 frame, for the vehicle page. */
  wide?: boolean;
  /** No frame of its own: the car stands on its card's floor (VehicleCard). */
  bare?: boolean;
}) {
  return (
    <div
      className={`relative w-full overflow-hidden ${bare ? "" : "bg-surface rounded-card"} ${wide ? "aspect-video sm:aspect-3/2" : "aspect-16/10"}`}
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
        <CarDrawing kind={kind} />
      )}
      {label && (
        <span
          className={`${LABEL} bg-selected text-selected-foreground pointer-events-none absolute top-3 left-3 z-10 rounded-full px-3 py-1.5`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * One painted silhouette per category, so a city car, an SUV and a van do not look alike while
 * real photos are missing. Same grammar for all: orange body, windows cut out, ink wheels.
 */
const SILHOUETTES: Record<
  VehicleCategory,
  { body: string; windows: string; wheels: [number, number]; r: number; cy: number }
> = {
  CITY: {
    body: "M32 86V72q2-8 14-10l18-3 18-20q5-5 13-5h32q9 0 14 7l12 18 9 2q10 2 10 12v13z",
    windows: "M84 40 70 56h34V40zM110 40v16h36l-10-13q-2-3-6-3z",
    wheels: [62, 142],
    r: 14,
    cy: 87,
  },
  COMPACT: {
    body: "M18 84V70q2-9 16-11l26-3 22-21q6-6 15-6h38q10 0 17 8l14 17 15 3q11 2 11 12v15z",
    windows: "M86 41 68 56h44V41zM120 41v15h40l-11-12q-3-3-7-3z",
    wheels: [56, 150],
    r: 15,
    cy: 86,
  },
  SUV: {
    body: "M16 88V64q0-8 9-10l24-3 16-21q4-5 11-5h60q8 0 12 6l14 21 14 3q10 3 10 12v21z",
    windows: "M74 32 60 50h40V32zM108 32v18h44l-12-15q-3-3-7-3z",
    wheels: [52, 152],
    r: 17,
    cy: 88,
  },
  MINIVAN: {
    body: "M14 88V40q0-10 10-10h98q8 0 13 5l26 26 18 4q10 3 10 12v11z",
    windows: "M26 38v18h40V38zM74 38v18h40V38zM122 38v18h30l-14-15q-3-3-7-3z",
    wheels: [50, 152],
    r: 16,
    cy: 88,
  },
  VAN: {
    body: "M10 90V28q0-8 8-8h112v70zM134 90V46h26q6 0 10 5l16 20q4 5 4 11v8z",
    windows: "M140 52v18h34l-12-15q-2-3-6-3z",
    wheels: [46, 156],
    r: 16,
    cy: 90,
  },
};

function CarDrawing({ kind = "COMPACT" }: { kind?: VehicleCategory }) {
  const s = SILHOUETTES[kind];
  return (
    <svg
      viewBox="0 0 200 125"
      className="absolute inset-0 m-auto h-3/4 w-3/4"
      aria-hidden="true"
      focusable="false"
    >
      {/* The road it stands on: a painted kerb line. */}
      <path className="fill-line" d="M0 104h200v4H0z" />
      <path className="fill-primary" d={s.body} />
      <path className="fill-surface" d={s.windows} />
      {s.wheels.map((cx) => (
        <g key={cx}>
          <circle className="fill-foreground" cx={cx} cy={s.cy} r={s.r} />
          <circle className="fill-surface" cx={cx} cy={s.cy} r={s.r * 0.4} />
        </g>
      ))}
    </svg>
  );
}
