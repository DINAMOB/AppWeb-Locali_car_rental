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
  facts = [],
  compactOnPhone = false,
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
  /** What a renter checks before choosing: deposit, mileage… Small tags above the price. */
  facts?: string[];
  /**
   * Phones: photo on the left, details on the right, so a long list stays short to scroll
   * (the fleet list). The home carousel keeps the tall card.
   */
  compactOnPhone?: boolean;
  /** Under the name: the rating. */
  children?: ReactNode;
}) {
  return (
    <article
      className={`group rounded-card ease-brand hover:shadow-card relative flex h-full flex-col p-4 transition duration-300 motion-safe:hover:-translate-y-[3px] ${
        compactOnPhone
          ? "max-sm:grid max-sm:grid-cols-[8rem_minmax(0,1fr)] max-sm:gap-x-4 max-sm:border max-sm:p-3 max-sm:hover:translate-y-0"
          : ""
      }`}
    >
      <div className={compactOnPhone ? "max-sm:row-span-5 max-sm:self-start" : undefined}>
        <VehicleImage src={imageUrl} sizes={sizes} label={compactOnPhone ? undefined : category} />
        {compactOnPhone && (
          <p className="text-muted mt-2 text-xs font-medium tracking-[0.1em] uppercase sm:hidden">
            {category}
          </p>
        )}
      </div>
      {compactOnPhone && (
        <p className="text-muted -mb-2 hidden pt-4 text-xs font-medium tracking-[0.1em] uppercase sm:block">
          {category}
        </p>
      )}
      <h3 className={`mt-4 text-xl ${compactOnPhone ? "max-sm:mt-0 max-sm:text-lg" : ""}`}>
        <Link
          href={href}
          className="group-hover:text-link transition-colors after:absolute after:inset-0"
        >
          {name}
        </Link>
      </h3>
      {/* Always there, even without a rating: the specs line stays at the same height. */}
      <div className={`mt-2 min-h-5 ${compactOnPhone ? "max-sm:mt-1 max-sm:min-h-0" : ""}`}>
        {children}
      </div>
      <p className={`text-muted mt-2 text-xs ${facts.length ? "mb-2" : "mb-4"}`}>
        {specs.join(" · ")}
      </p>
      {facts.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-1.5">
          {facts.map((f) => (
            <li key={f} className="bg-surface rounded-control px-2 py-0.5 text-xs font-medium">
              {f}
            </li>
          ))}
        </ul>
      )}
      <div className="group-hover:border-accent mt-auto border-t pt-3 transition-colors duration-300">
        <p
          className={`text-3xl/none font-semibold tracking-tight tabular-nums ${compactOnPhone ? "max-sm:text-2xl/none" : ""}`}
        >
          {price}
        </p>
        <p className="text-muted mt-2 text-xs">{priceNote}</p>
      </div>
    </article>
  );
}
