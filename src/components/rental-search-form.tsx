import { getLocale, getTranslations } from "next-intl/server";
import { DateTimeField, type DateTimeFieldLabels } from "@/components/date-time-field";
import { getPathname } from "@/i18n/navigation";
import { BUTTON_PRIMARY, EYEBROW } from "@/components/ui";
import { DEFAULT_PICKUP_TIME, DEFAULT_RETURN_TIME } from "@/lib/rental-search";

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
 * URL. The dates only: the filters are chosen on /cars.
 * Dates are optional: none = whole fleet (filters only); only one = error shown by
 * parseRentalSearch ("invalidDates").
 */
/** Id of the home page's booking panel. */
export const EXPRESS_FORM_ID = "express-search";

export async function RentalSearchForm({
  values = {},
  variant,
  vehiclePath,
  minDay,
}: {
  values?: SearchValues;
  /** express: home panel. fleet: /cars, the two fields alone, in the page's own form
      (fleet-search.tsx). vehicle: on a vehicle page, back to that page with the dates. */
  variant: "express" | "fleet" | "vehicle";
  /** variant "vehicle": the page the form comes back to, e.g. "/cars/<id>". */
  vehiclePath?: string;
  /** Agency day "YYYY-MM-DD": earlier days are greyed out in the date picker. */
  minDay?: string;
}) {
  const [t, locale] = await Promise.all([getTranslations("Search"), getLocale()]);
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
      <legend className={`${EYEBROW} float-left w-full`}>{label}</legend>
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

  /** /cars and vehicle page: an outlined field per moment. */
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

  if (variant === "fleet") {
    return (
      <>
        {moment("start", t("pickup"), DEFAULT_PICKUP_TIME)}
        {moment("end", t("return"), DEFAULT_RETURN_TIME)}
      </>
    );
  }

  if (variant === "vehicle") {
    return (
      <form action={action} method="get" className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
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

  return (
    <form
      // The home page's sticky bar (sticky-search-bar.tsx) submits this form by its id.
      id={EXPRESS_FORM_ID}
      action={action}
      method="get"
      // Opaque panel: readability must not depend on the photo behind it.
      className="bg-background text-foreground rounded-panel shadow-raised mx-auto w-full max-w-[38.75rem] p-5 text-left sm:p-8"
    >
      <p className={`${EYEBROW} text-link`}>{t("title")}</p>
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
