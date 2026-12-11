import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { DateTimeField, type DateTimeFieldLabels } from "@/components/date-time-field";
import { getPathname } from "@/i18n/navigation";
import { VehicleFilters } from "@/components/vehicle-filters";
import { BUTTON_PRIMARY, LABEL, SECTION_TITLE } from "@/components/ui";
import { formatDateTimeRange } from "@/lib/date-format";
import {
  DEFAULT_PICKUP_TIME,
  DEFAULT_RETURN_TIME,
  FUEL_TYPES,
  agencyDateTime,
  TRANSMISSIONS,
  VEHICLE_CATEGORIES,
  type FleetOption,
  type FuelType,
  type Transmission,
  type VehicleCategory,
} from "@/lib/rental-search";

export type SearchValues = {
  start?: string;
  startTime?: string;
  end?: string;
  endTime?: string;
  fuel?: string;
  category?: string;
  transmission?: string;
};

/**
 * Plain GET form to /cars: works without JavaScript and produces a shareable
 * URL. Used as the home "quick booking" panel (dates only), as the fleet filter bar, and on
 * a vehicle page (variant "vehicle": dates only, back to that page with the dates).
 * Dates are optional: none = whole fleet (filters only); only one = error shown by
 * parseRentalSearch ("invalidDates").
 */
/** Id of the home page's booking panel. */
export const EXPRESS_FORM_ID = "express-search";

export async function RentalSearchForm({
  options,
  values = {},
  variant,
  vehiclePath,
  minDay,
}: {
  /** Filters offered in the sidebar; the home panel has dates only. */
  options?: FleetOption[];
  values?: SearchValues;
  /** express: home panel. sidebar: /cars, a column on the left from lg, stacked above below. */
  variant: "express" | "sidebar" | "vehicle";
  /** variant "vehicle": the page the form comes back to, e.g. "/cars/<id>". */
  vehiclePath?: string;
  /** Agency day "YYYY-MM-DD": earlier days are greyed out in the date picker. */
  minDay?: string;
}) {
  const [t, tc, locale, format] = await Promise.all([
    getTranslations("Search"),
    getTranslations("Cars"),
    getLocale(),
    getFormatter(),
  ]);
  const sidebar = variant === "sidebar";

  const labels = (legend: string): DateTimeFieldLabels => ({
    legend,
    choose: t("chooseDate"),
    date: t("date"),
    time: t("time"),
    hours: t("hours"),
    minutes: t("minutes"),
    previousMonth: t("previousMonth"),
    nextMonth: t("nextMonth"),
    confirm: t("confirm"),
  });

  /** Home: a cream tile per moment, date on top and time underneath. */
  const tile = (prefix: "start" | "end", label: string, defaultTime: string) => (
    <fieldset className="bg-surface rounded-card focus-within:border-foreground flex min-w-0 flex-col gap-2 border border-transparent p-2.5 transition-colors sm:p-4">
      {/* float: a legend otherwise sits on the fieldset border. */}
      <legend className={`${LABEL} float-left w-full`}>{label}</legend>
      <DateTimeField
        name={prefix}
        look="tile"
        defaultDate={values[prefix]}
        defaultTime={values[`${prefix}Time`] ?? defaultTime}
        minDay={minDay}
        labels={labels(label)}
      />
    </fieldset>
  );

  /** /cars sidebar and vehicle page: an outlined field per moment. */
  const moment = (prefix: "start" | "end", label: string, defaultTime: string) => (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <DateTimeField
        name={prefix}
        look="field"
        defaultDate={values[prefix]}
        defaultTime={values[`${prefix}Time`] ?? defaultTime}
        minDay={minDay}
        labels={labels(label)}
      />
    </fieldset>
  );

  const action = getPathname({
    href: variant === "vehicle" ? (vehiclePath ?? "/cars") : "/cars",
    locale,
  });

  if (variant === "vehicle") {
    return (
      <form action={action} method="get" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {moment("start", t("pickup"), DEFAULT_PICKUP_TIME)}
          {moment("end", t("return"), DEFAULT_RETURN_TIME)}
        </div>
        {/* With JavaScript, VehicleQuote updates the price at every change: no button needed. */}
        <noscript>
          <button type="submit" className={`${BUTTON_PRIMARY} w-full`}>
            {t("checkVehicle")}
          </button>
        </noscript>
      </form>
    );
  }

  if (!sidebar) {
    return (
      <form
        // The home page's sticky bar (sticky-search-bar.tsx) submits this form by its id.
        id={EXPRESS_FORM_ID}
        action={action}
        method="get"
        // Opaque panel: readability must not depend on the photo behind it.
        className="bg-background text-foreground rounded-panel shadow-raised mx-auto w-full max-w-[38.75rem] p-5 text-left sm:p-8"
      >
        <p className={`${LABEL} text-link`}>{t("title")}</p>
        {/* Phones: the label above already says it, and the button must stay on screen. */}
        <h2 className="mt-3 text-2xl tracking-tight max-sm:sr-only sm:text-3xl">{t("headline")}</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          {tile("start", t("pickup"), DEFAULT_PICKUP_TIME)}
          <span aria-hidden="true" className="text-muted self-center text-xl max-sm:hidden">
            →
          </span>
          {tile("end", t("return"), DEFAULT_RETURN_TIME)}
        </div>
        <button type="submit" className={`${BUTTON_PRIMARY} mt-5 w-full`}>
          {t("submit")}
        </button>
      </form>
    );
  }

  const activeFilters = [values.start, values.fuel, values.category, values.transmission].filter(
    Boolean,
  ).length;
  // Folded on phones: the chosen period stays in sight on the button itself.
  const from = agencyDateTime(values.start ?? "", values.startTime || DEFAULT_PICKUP_TIME);
  const to = agencyDateTime(values.end ?? "", values.endTime || DEFAULT_RETURN_TIME);
  const period = from && to ? formatDateTimeRange(format, from, to) : null;

  // Below lg: only a bar fixed at the foot of the screen (owner request), above the phone tab bar
  // (mobile-tab-bar.tsx, 3.5rem + its border); the footer leaves room for it (site-footer.tsx).
  // Folded, so the cars come first; it unfolds upwards. A CSS-only checkbox: it works without
  // JavaScript, and never hides the column on a larger screen, even for an instant.
  return (
    <div
      data-fleet-search
      className="max-lg:bg-surface max-lg:border-accent max-lg:shadow-raised max-lg:fixed max-lg:inset-x-0 max-lg:z-30 max-lg:flex max-lg:flex-col max-lg:border-t-2 max-lg:py-2 max-md:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] md:max-lg:bottom-0 md:max-lg:pb-[calc(0.5rem+env(safe-area-inset-bottom))] print:hidden"
    >
      <input id="fleet-filters" type="checkbox" className="peer sr-only lg:hidden" />
      <label
        htmlFor="fleet-filters"
        className="max-lg:wrap peer-focus-visible:[&>span]:outline-link block cursor-pointer lg:hidden peer-focus-visible:[&>span]:outline-2"
      >
        <span
          className={`${LABEL} rounded-control border-field bg-background flex min-h-12 items-center justify-between gap-3 border px-4 py-2`}
        >
          <span className="min-w-0">
            {activeFilters > 0 ? t("filtersActive", { count: activeFilters }) : t("filters")}
            {period && (
              <span className="text-foreground block font-sans text-sm font-medium tracking-normal normal-case tabular-nums">
                {period}
              </span>
            )}
          </span>
          {/* Unfolds upwards: the arrow points where the panel opens. */}
          <span aria-hidden="true">▴</span>
        </span>
      </label>
      <form
        action={action}
        method="get"
        // order-first: above the bar's button. Scrolls inside: never taller than the screen.
        className="max-lg:wrap space-y-5 max-lg:order-first max-lg:hidden max-lg:max-h-[calc(100dvh-14rem)] max-lg:overflow-y-auto max-lg:pt-2 max-lg:pb-4 max-lg:peer-checked:block"
      >
        <h2 className={`${SECTION_TITLE} max-lg:sr-only`}>{t("filters")}</h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 lg:gap-3">
          {moment("start", t("pickup"), DEFAULT_PICKUP_TIME)}
          {moment("end", t("return"), DEFAULT_RETURN_TIME)}
        </div>

        {/* Only values present in the fleet are offered (see listFleetOptions). */}
        {options && (
          <VehicleFilters
            options={options}
            compact
            defaultFuel={values.fuel}
            defaultCategory={values.category}
            defaultTransmission={values.transmission}
            labels={{
              fuel: t("fuel"),
              category: t("category"),
              transmission: t("transmission"),
              all: t("all"),
              fuels: Object.fromEntries(FUEL_TYPES.map((f) => [f, tc(`fuel.${f}`)])) as Record<
                FuelType,
                string
              >,
              categories: Object.fromEntries(
                VEHICLE_CATEGORIES.map((c) => [c, tc(`category.${c}`)]),
              ) as Record<VehicleCategory, string>,
              transmissions: Object.fromEntries(
                TRANSMISSIONS.map((tr) => [tr, tc(`transmission.${tr}`)]),
              ) as Record<Transmission, string>,
            }}
          />
        )}

        <button type="submit" className={`${BUTTON_PRIMARY} w-full lg:min-h-10`}>
          {t("update")}
        </button>
      </form>
    </div>
  );
}
