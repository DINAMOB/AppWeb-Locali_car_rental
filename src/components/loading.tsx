import { useTranslations } from "next-intl";

const BLOCK = "bg-surface rounded-card motion-safe:animate-pulse";

/** On a mist card the grey must be darker than the card. */
const BONE = "bg-line rounded-control motion-safe:animate-pulse";

/**
 * Suspense fallback: grey blocks shaped like what is coming (a list of rows, or a grid of vehicle
 * cards), so the page does not jump when it arrives. The word "Loading" stays for screen readers.
 */
export function Loading({ variant = "rows" }: { variant?: "rows" | "cards" }) {
  const t = useTranslations("Common");
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{t("loading")}</span>
      {variant === "cards" ? (
        <div
          aria-hidden="true"
          className="grid gap-3 sm:grid-cols-[repeat(auto-fill,minmax(min(16.5rem,100%),1fr))] sm:gap-5"
        >
          {/* Shaped like VehicleCard: one row on a phone, a tall card above. */}
          {Array.from({ length: 6 }, (_, i) => (
            <div
              key={i}
              className="bg-surface rounded-card p-5 max-sm:grid max-sm:grid-cols-[7.5rem_minmax(0,1fr)] max-sm:items-center max-sm:gap-x-3.5"
            >
              <div className="space-y-2.5 max-sm:col-start-2">
                <div className={`${BONE} h-3.5 w-1/3 max-sm:hidden`} />
                <div className={`${BONE} h-7 w-3/4`} />
              </div>
              <div
                className={`${BONE} my-5 aspect-16/10 max-sm:col-start-1 max-sm:row-span-3 max-sm:row-start-1 max-sm:my-0`}
              />
              <div className={`${BONE} h-3.5 w-3/5 max-sm:col-start-2 max-sm:mt-2.5`} />
              <div className={`${BONE} mt-4 h-9 w-1/2 max-sm:col-start-2 max-sm:mt-3 max-sm:h-7`} />
            </div>
          ))}
        </div>
      ) : (
        <div aria-hidden="true" className="space-y-3">
          <div className={`${BLOCK} h-6 w-1/3`} />
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className={`${BLOCK} h-20`} />
          ))}
        </div>
      )}
    </div>
  );
}
