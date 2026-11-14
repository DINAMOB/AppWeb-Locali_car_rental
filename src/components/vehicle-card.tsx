import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { VehicleImage } from "./vehicle-image";

/**
 * Vehicle card of the fleet list and the home carousel. The whole card opens the vehicle
 * page: the link stays on the name (a label that makes sense out of context) and its
 * ::after covers the card.
 */
export function VehicleCard({
  href,
  name,
  category,
  imageUrl,
  sizes,
  specs,
  price,
  priceNote,
  children,
}: {
  href: string;
  name: string;
  category: string;
  imageUrl: string | null;
  /** See VehicleImage. */
  sizes: string;
  /** Seats, gearbox, fuel…: one line, separated by middle dots. */
  specs: string[];
  /** Amount in large type ("45 €"), and what it covers underneath ("per day"). */
  price: string;
  priceNote: string;
  /** Under the name: the rating. */
  children?: ReactNode;
}) {
  return (
    <article className="group rounded-card ease-brand hover:shadow-card relative flex h-full flex-col p-4 transition duration-300 motion-safe:hover:-translate-y-[3px]">
      <VehicleImage src={imageUrl} sizes={sizes} label={category} />
      <h3 className="mt-4 text-xl">
        <Link
          href={href}
          className="group-hover:text-link transition-colors after:absolute after:inset-0"
        >
          {name}
        </Link>
      </h3>
      {/* Always there, even without a rating: the specs line stays at the same height. */}
      <div className="mt-2 min-h-5">{children}</div>
      <p className="text-muted mt-2 mb-4 text-xs">{specs.join(" · ")}</p>
      <div className="group-hover:border-accent mt-auto border-t pt-3 transition-colors duration-300">
        <p className="text-3xl/none font-semibold tracking-tight tabular-nums">{price}</p>
        <p className="text-muted mt-2 text-xs">{priceNote}</p>
      </div>
    </article>
  );
}
