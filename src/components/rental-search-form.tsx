import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { DateTimeField, type DateTimeFieldLabels } from "@/components/date-time-field";
import { getPathname } from "@/i18n/navigation";
import { VehicleFilters } from "@/components/vehicle-filters";
import { BUTTON_PRIMARY, LABEL, SECTION_TITLE } from "@/components/ui";
import { AGENCY } from "@/lib/agency";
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
  const [t, tc, ta, locale, format] = await Promise.all([
    getTranslations("Search"),
    getTranslations("Cars"),
    getTranslations("Agency"),
    getLocale(),
    getFormatter(),
  ]);
  const sidebar = variant === "sidebar";

  const labels = (legend: string): DateTimeFieldLabels => ({
    legend,
    choose: t("chooseDate"),
    date: t("date"),
    time: t("time"),
    previousMonth: t("previousMonth"),
    nextMonth: t("nextMonth"),
    close: t("close"),
  });

  /** Home: a label above an outlined box per moment, date and time side by side. */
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
        aria-label={t("headline")}
        // The home search panel (DESIGN.md, "Plein phare"): white, rounded, laid over the photo.
        // One row on large screens: the place, the two moments, the button. Compact (owner):
        // 64rem at most, centred on the photo, the button its own height, never a stretched block.
        className="bg-background text-foreground rounded-card shadow-raised mx-auto grid w-full max-w-5xl gap-3 p-3 text-left sm:grid-cols-2 sm:p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-3"
      >
        {/* One agency: the place is a fact, not a field. */}
        <div className="bg-surface rounded-card flex min-w-0 flex-col justify-center gap-2 p-2.5 sm:col-span-2 sm:p-4 lg:col-span-1 lg:self-stretch">
          <p className={LABEL}>{ta("pickupPlace")}</p>
          <p className="flex min-w-0 items-center gap-2 text-base font-medium">
            <PinIcon />
            {AGENCY.address ? (
              <span className="truncate">{AGENCY.address}</span>
            ) : (
              <span className="text-danger truncate">{ta("toComplete")}</span>
            )}
          </p>
        </div>
        {tile("start", t("pickup"), DEFAULT_PICKUP_TIME)}
        {tile("end", t("return"), DEFAULT_RETURN_TIME)}
        <button
          type="submit"
          className={`${BUTTON_PRIMARY} min-h-12 w-full sm:col-span-2 lg:col-span-1 lg:w-auto lg:px-6`}
        >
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

  // Phones: the filters are folded, so the available cars come first. A CSS-only checkbox: it works
  // without JavaScript, and never hides the column on a larger screen, even for an instant.
  return (
    <div className="border-b pb-4 lg:border-b-0 lg:pb-0">
      <input id="fleet-filters" type="checkbox" className="peer sr-only lg:hidden" />
      <label
        htmlFor="fleet-filters"
        className={`${LABEL} rounded-control border-field peer-focus-visible:outline-link flex min-h-12 cursor-pointer items-center justify-between gap-3 border px-4 py-2 peer-focus-visible:outline-2 lg:hidden`}
      >
        <span className="min-w-0">
          {activeFilters > 0 ? t("filtersActive", { count: activeFilters }) : t("filters")}
          {period && (
            <span className="text-foreground block font-sans text-sm font-medium tracking-normal normal-case tabular-nums">
              {period}
            </span>
          )}
        </span>
        <span aria-hidden="true">▾</span>
      </label>
      <form
        action={action}
        method="get"
        className="space-y-5 max-lg:mt-4 max-lg:hidden max-lg:peer-checked:block"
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

function PinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="text-link size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
    >
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
