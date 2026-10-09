import { getLocale, getTranslations } from "next-intl/server";
import { PickerInput } from "@/components/picker-input";
import { getPathname } from "@/i18n/navigation";
import { VehicleFilters } from "@/components/vehicle-filters";
import {
  DEFAULT_PICKUP_TIME,
  DEFAULT_RETURN_TIME,
  FUEL_TYPES,
  VEHICLE_CATEGORIES,
  type FuelType,
  type VehicleCategory,
} from "@/lib/rental-search";

export type SearchValues = {
  start?: string;
  startTime?: string;
  end?: string;
  endTime?: string;
  fuel?: string;
  category?: string;
};

/**
 * Plain GET form to /cars: works without JavaScript and produces a shareable
 * URL. Used as the home "quick booking" panel and as the fleet filter bar.
 */
export async function RentalSearchForm({
  options,
  values = {},
  variant,
}: {
  options: { fuel: FuelType; category: VehicleCategory }[];
  values?: SearchValues;
  variant: "express" | "bar";
}) {
  const [t, tc, locale] = await Promise.all([
    getTranslations("Search"),
    getTranslations("Cars"),
    getLocale(),
  ]);
  const input =
    "w-full rounded border border-field bg-field-background px-3 py-2 font-mono tabular-nums";

  const moment = (prefix: "start" | "end", label: string, defaultTime: string) => (
    <fieldset className="grid min-w-0 grid-cols-2 gap-2">
      <legend className="mb-1 text-xs font-semibold tracking-widest uppercase">{label}</legend>
      <label className="min-w-0">
        <span className="sr-only">{t("date")}</span>
        <PickerInput
          type="date"
          name={prefix}
          defaultValue={values[prefix]}
          required
          className={input}
        />
      </label>
      <label className="min-w-0">
        <span className="sr-only">{t("time")}</span>
        <PickerInput
          type="time"
          name={`${prefix}Time`}
          step={900}
          defaultValue={values[`${prefix}Time`] ?? defaultTime}
          className={input}
        />
      </label>
    </fieldset>
  );

  return (
    <form
      action={getPathname({ href: "/cars", locale })}
      method="get"
      className={
        variant === "express"
          ? "bg-surface border-accent mx-auto w-full max-w-xl space-y-4 rounded-lg border-t-4 p-5 text-left"
          : "space-y-4 border-b pb-6"
      }
    >
      {variant === "express" && <h2 className="text-lg font-semibold">{t("title")}</h2>}

      <div className="grid gap-4 sm:grid-cols-2">
        {moment("start", t("pickup"), DEFAULT_PICKUP_TIME)}
        {moment("end", t("return"), DEFAULT_RETURN_TIME)}
      </div>

      {/* Only fuels and categories present in the fleet are offered (see listFleetOptions). */}
      <VehicleFilters
        options={options}
        defaultFuel={values.fuel}
        defaultCategory={values.category}
        labels={{
          fuel: t("fuel"),
          category: t("category"),
          all: t("all"),
          fuels: Object.fromEntries(FUEL_TYPES.map((f) => [f, tc(`fuel.${f}`)])) as Record<
            FuelType,
            string
          >,
          categories: Object.fromEntries(
            VEHICLE_CATEGORIES.map((c) => [c, tc(`category.${c}`)]),
          ) as Record<VehicleCategory, string>,
        }}
      />

      <button
        type="submit"
        className="bg-primary text-primary-foreground min-h-12 w-full rounded px-4"
      >
        {variant === "express" ? t("submit") : t("update")}
      </button>
    </form>
  );
}
