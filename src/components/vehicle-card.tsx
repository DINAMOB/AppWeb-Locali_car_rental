import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { VehicleCategory } from "@/lib/rental-search";
import { VehicleImage } from "./vehicle-image";
import { LABEL } from "./ui";

/**
 * Vehicle card of the fleet list and the home carousel (DESIGN.md, "Plein phare"): the car on
 * the mist showroom floor, its name in heavy capitals, specs as chips, the price in large type
 * and an orange arrow. The whole card opens the vehicle page: the link stays on the name (a
 * label that makes sense out of context) and its ::after covers the card.
 */
export function VehicleCard({
  href,
  name,
  category,
  kind,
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
  /** Category key: the drawn silhouette when there is no photo. */
  kind?: VehicleCategory;
  imageUrl: string | null;
  /** See VehicleImage. */
  sizes: string;
  /** Seats, gearbox, fuel…: one chip each. */
  specs: string[];
  /** Amount in large type ("45 €"), and what it covers next to it ("per day"). */
  price: string;
  priceNote: string;
  /** What a renter checks before choosing: deposit, mileage… Outlined chips after the specs. */
  facts?: string[];
  /**
   * Phones: the car on the left, details on the right, so a long list stays short to scroll
   * (the fleet list). The home carousel keeps the tall card.
   */
  compactOnPhone?: boolean;
  /** Under the name: the rating. */
  children?: ReactNode;
}) {
  const compact = (classes: string) => (compactOnPhone ? classes : "");
  return (
    <article
      className={`group bg-surface rounded-card hover:shadow-raised relative flex h-full flex-col overflow-hidden border p-5 transition-shadow duration-300 ${compact(
        "max-sm:grid max-sm:grid-cols-[5.5rem_minmax(0,1fr)] max-sm:content-start max-sm:gap-x-3 max-sm:p-4",
      )}`}
    >
      <p className={`${LABEL} text-muted ${compact("max-sm:col-start-2")}`}>{category}</p>
      <h3 className={`font-display mt-1 text-3xl ${compact("max-sm:col-start-2 max-sm:text-2xl")}`}>
        <Link
          href={href}
          className="group-hover:text-link transition-colors after:absolute after:inset-0"
        >
          {name}
        </Link>
      </h3>
      {/* The rating and the car let clicks through to the name link's ::after, which covers the
          card: the stars (positioned) and the car's zoom (a transform) paint above it, and were
          the spots of the card that opened nothing. Neither holds a control. */}
      {children && (
        <div className={`pointer-events-none mt-2 ${compact("max-sm:col-start-2")}`}>
          {children}
        </div>
      )}
      <div
        className={`ease-brand pointer-events-none mt-3 transition-transform duration-500 motion-safe:group-hover:scale-[1.03] ${compact(
          "max-sm:col-start-1 max-sm:row-span-4 max-sm:row-start-1 max-sm:mt-0 max-sm:self-center",
        )}`}
      >
        <VehicleImage src={imageUrl} sizes={sizes} kind={kind} bare />
      </div>
      <ul className={`mt-3 flex flex-wrap gap-2 ${compact("max-sm:col-start-2 max-sm:gap-1.5")}`}>
        {specs.map((s) => (
          <li key={s} className="bg-background rounded-full px-3 py-1 text-xs font-medium">
            {s}
          </li>
        ))}
        {facts.map((f) => (
          <li key={f} className="border-field rounded-full border px-3 py-1 text-xs font-medium">
            {f}
          </li>
        ))}
      </ul>
      <div
        className={`mt-auto flex items-end justify-between gap-4 pt-5 ${compact("max-sm:col-span-2 max-sm:pt-4")}`}
      >
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-display text-4xl/none tabular-nums">{price}</span>
          <span className="text-muted text-sm">{priceNote}</span>
        </p>
        <span
          aria-hidden="true"
          className="bg-primary text-primary-foreground group-hover:shadow-raised grid size-11 shrink-0 place-items-center rounded-full transition-colors"
        >
          <svg
            viewBox="0 0 16 16"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path d="M2 8h12M9 3l5 5-5 5" />
          </svg>
        </span>
      </div>
    </article>
  );
}
