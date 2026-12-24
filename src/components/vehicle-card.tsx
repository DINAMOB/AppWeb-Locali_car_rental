import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import type { VehicleCategory } from "@/lib/rental-search";
import { LineIcon } from "./line-icon";
import { VehicleImage } from "./vehicle-image";

/**
 * Vehicle card of the fleet list and the home carousel (DESIGN.md, "Plein phare"): the car on
 * the mist showroom floor, its name in heavy capitals, its specs in one line, the price in large
 * type and an orange arrow. The whole card opens the vehicle page: the link stays on the name (a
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
  phoneNote = priceNote,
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
  /** Gearbox, fuel, seats, in one line. */
  specs: string;
  /** Amount in large type ("45 €"), and what it covers under it ("for 4 days, 45 € / day"). */
  price: string;
  priceNote: string;
  /** The same, shorter, for the one-row card of a phone. */
  phoneNote?: string;
  /**
   * Phones: one row, the car on the left and the rest beside it, so several cars fit the screen
   * (the fleet list). The home carousel keeps the tall card.
   */
  compactOnPhone?: boolean;
  /** Under the name: the rating. */
  children?: ReactNode;
}) {
  const compact = (classes: string) => (compactOnPhone ? classes : "");
  return (
    <article
      className={`group bg-surface rounded-card hover:shadow-raised relative flex h-full flex-col p-5 transition-shadow duration-200 ${compact(
        "max-sm:grid max-sm:grid-cols-[7.5rem_minmax(0,1fr)] max-sm:content-center max-sm:gap-x-3.5 max-sm:py-3.5 max-sm:pr-4 max-sm:pl-2.5",
      )}`}
    >
      <p className={`text-muted text-sm ${compact("max-sm:sr-only")}`}>{category}</p>
      <h3
        className={`font-display mt-0.5 text-[2.125rem] ${compact("max-sm:col-start-2 max-sm:mt-0 max-sm:text-[1.6875rem]")}`}
      >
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
        <div
          className={`pointer-events-none mt-2 empty:hidden ${compact("max-sm:col-start-2 max-sm:mt-1")}`}
        >
          {children}
        </div>
      )}
      <div
        className={`pointer-events-none mt-3 ${compact(
          "max-sm:col-start-1 max-sm:row-span-5 max-sm:row-start-1 max-sm:mt-0 max-sm:self-center",
        )}`}
      >
        <VehicleImage src={imageUrl} sizes={sizes} kind={kind} bare />
      </div>
      <p className={`text-muted mt-3 text-sm ${compact("max-sm:col-start-2 max-sm:mt-1")}`}>
        {specs}
      </p>
      <div
        className={`mt-auto flex items-end justify-between gap-3 pt-3.5 ${compact("max-sm:col-start-2 max-sm:items-center max-sm:pt-2")}`}
      >
        <p className="min-w-0">
          <span
            className={`font-display block text-[2.75rem] leading-[0.85] whitespace-nowrap tabular-nums ${compact("max-sm:text-[2rem]")}`}
          >
            {price}
          </span>
          <span className={`text-muted mt-1.5 block text-sm ${compact("max-sm:mt-1")}`}>
            {phoneNote === priceNote ? (
              priceNote
            ) : (
              <>
                <span className="max-sm:hidden">{priceNote}</span>
                <span className="sm:hidden">{phoneNote}</span>
              </>
            )}
          </span>
        </p>
        <span
          aria-hidden="true"
          className={`bg-primary text-primary-foreground grid size-11 shrink-0 place-items-center rounded-full ${compact("max-sm:text-link max-sm:size-auto max-sm:bg-transparent")}`}
        >
          <LineIcon name="arrowRight" className={`size-5 ${compact("max-sm:hidden")}`} />
          {compactOnPhone && <LineIcon name="chevronRight" className="size-5.5 sm:hidden" />}
        </span>
      </div>
    </article>
  );
}
