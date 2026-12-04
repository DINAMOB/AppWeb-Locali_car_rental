import { useTranslations } from "next-intl";

const BLOCK = "bg-surface rounded-card motion-safe:animate-pulse";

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
          className="grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-3 sm:gap-6"
        >
          {/* Shaped like VehicleCard: label, name, the car, chips, price. */}
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="rounded-card space-y-3 border p-5">
              <div className={`${BLOCK} h-3 w-1/4`} />
              <div className={`${BLOCK} aspect-16/10`} />
              <div className={`${BLOCK} h-6 w-2/3`} />
              <div className={`${BLOCK} h-4 w-1/2`} />
              <div className={`${BLOCK} h-8 w-1/3`} />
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
