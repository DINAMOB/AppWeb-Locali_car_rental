import { getLocale, getTranslations } from "next-intl/server";
import { PickerInput } from "@/components/picker-input";
import { getPathname } from "@/i18n/navigation";
import { VehicleFilters } from "@/components/vehicle-filters";
import { BUTTON_PRIMARY, LABEL } from "@/components/ui";
import {
  DEFAULT_PICKUP_TIME,
  DEFAULT_RETURN_TIME,
  TIME_SLOTS,
  FUEL_TYPES,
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
  const [t, tc, locale] = await Promise.all([
    getTranslations("Search"),
    getTranslations("Cars"),
    getLocale(),
  ]);
  const sidebar = variant === "sidebar";

  // A time typed in the URL that is not a quarter hour stays selectable instead of
  // being silently replaced by the first slot.
  const slotsFor = (time: string) =>
    TIME_SLOTS.includes(time) ? TIME_SLOTS : [...TIME_SLOTS, time].sort();

  // Time: a list, not <input type="time">: that one follows the browser language and
  // shows AM/PM in English. Slots are 24-hour, every 15 minutes.
  const timeSelect = (prefix: "start" | "end", time: string, className: string) => (
    <label className="min-w-0">
      <span className="sr-only">{t("time")}</span>
      <select name={`${prefix}Time`} defaultValue={time} className={`${className} cursor-pointer`}>
        {slotsFor(time).map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );

  /** Home: a cream tile per moment, date on top and time underneath, split by a rule. */
  const tile = (prefix: "start" | "end", label: string, defaultTime: string) => {
    const field =
      // Phones: two tiles side by side leave ~120 px for "jj/mm/aaaa" and its icon.
      "w-full min-w-0 bg-transparent font-medium tabular-nums text-sm sm:text-lg py-1";
    return (
      <fieldset className="bg-surface rounded-card focus-within:border-accent flex min-w-0 flex-col gap-2 border border-transparent p-2.5 transition-colors sm:p-4">
        {/* float: a legend otherwise sits on the fieldset border. */}
        <legend className={`${LABEL} float-left w-full`}>{label}</legend>
        <label className="min-w-0">
          <span className="sr-only">{t("date")}</span>
          <PickerInput
            type="date"
            name={prefix}
            defaultValue={values[prefix]}
            min={minDay}
            className={field}
          />
        </label>
        <div className="border-t pt-2">
          {timeSelect(prefix, values[`${prefix}Time`] ?? defaultTime, field)}
        </div>
      </fieldset>
    );
  };

  /** /cars sidebar: in the narrow column (lg+), date and time stack. */
  const moment = (prefix: "start" | "end", label: string, defaultTime: string) => {
    const input =
      "w-full rounded-control border border-field bg-field-background px-3 py-2 tabular-nums lg:py-1.5 lg:text-sm";
    return (
      <fieldset
        // Date takes the free width, time a fixed one ("23:45" + arrow): an even split
        // clipped the date ("jj/mm/aaaa" + calendar icon needs ~150 px).
        className="grid min-w-0 grid-cols-[minmax(0,1fr)_7rem] gap-2 lg:grid-cols-1 lg:gap-1.5"
      >
        <legend className={`${LABEL} text-muted mb-1`}>{label}</legend>
        <label className="min-w-0">
          <span className="sr-only">{t("date")}</span>
          <PickerInput
            type="date"
            name={prefix}
            defaultValue={values[prefix]}
            min={minDay}
            className={input}
          />
        </label>
        {timeSelect(prefix, values[`${prefix}Time`] ?? defaultTime, input)}
      </fieldset>
    );
  };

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
        action={action}
        method="get"
        // Opaque panel: readability must not depend on the photo behind it.
        className="bg-background text-foreground rounded-panel shadow-raised w-full max-w-[38.75rem] p-5 text-left sm:p-8"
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

  // Phones: the filters are folded, so the available cars come first. A CSS-only checkbox: it works
  // without JavaScript, and never hides the column on a larger screen, even for an instant.
  return (
    <div className="border-b pb-4 lg:border-b-0 lg:pb-0">
      <input id="fleet-filters" type="checkbox" className="peer sr-only" />
      <label
        htmlFor="fleet-filters"
        className={`${LABEL} rounded-control border-field peer-focus-visible:outline-link flex min-h-12 cursor-pointer items-center justify-between border px-4 peer-focus-visible:outline-2 lg:hidden`}
      >
        {activeFilters > 0 ? t("filtersActive", { count: activeFilters }) : t("filters")}
        <span aria-hidden="true">▾</span>
      </label>
      <form
        action={action}
        method="get"
        className="space-y-5 max-lg:mt-4 max-lg:hidden max-lg:peer-checked:block"
      >
        <h2 className={`${LABEL} text-link max-lg:sr-only`}>{t("filters")}</h2>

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
