import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import {
  FleetBar,
  FleetDates,
  FleetFilters,
  FleetPeriodLink,
  FleetResults,
  FleetSearch,
} from "@/components/fleet-search";
import { LineIcon } from "@/components/line-icon";
import { Loading } from "@/components/loading";
import { PhoneBar } from "@/components/phone-bar";
import { RatingSummaryView } from "@/components/rating-summary";
import { RentalSearchForm, type SearchValues } from "@/components/rental-search-form";
import { BUTTON_SECONDARY } from "@/components/ui";
import { VehicleCard } from "@/components/vehicle-card";
import { getPathname } from "@/i18n/navigation";
import { discountsForVehicle } from "@/lib/discount";
import { formatCents } from "@/lib/money";
import { quoteRental } from "@/lib/rental-quote";
import {
  agencyDayAndTime,
  FUEL_TYPES,
  onlineEarliestStart,
  parseRentalSearch,
  TRANSMISSIONS,
  VEHICLE_CATEGORIES,
} from "@/lib/rental-search";
import { getSession } from "@/server/auth";
import { listActiveDiscounts } from "@/server/discounts";
import { getLegalInfo } from "@/server/legal-documents";
import { getRatingSummaries } from "@/server/ratings";
import { listAvailableVehicles, listFleetOptions, suggestFreePeriods } from "@/server/vehicles";

type SearchParams = PageProps<"/[locale]/cars">["searchParams"];

export async function generateMetadata() {
  const t = await getTranslations("Cars");
  return { title: t("title") };
}

export default async function CarsPage({ searchParams }: PageProps<"/[locale]/cars">) {
  const t = await getTranslations("Cars");
  return (
    <>
      <PhoneBar back="/" title={t("title")} as="h1" />
      <Suspense
        fallback={
          <>
            <Head title={t("title")} />
            <div className="pt-4 lg:pt-8 lg:pl-[18.5rem]">
              <Loading variant="cards" />
            </div>
          </>
        }
      >
        <SearchResults searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** The grey band of the list: the title, and the dates beside it from lg up. */
function Head({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="bg-surface relative z-30 mx-[calc(50%-50vw)] flex flex-wrap items-end justify-between gap-x-12 gap-y-6 px-[calc(50vw-50%)] max-lg:contents lg:-mt-8 lg:pt-9 lg:pb-7">
      <h1 className="text-[clamp(2.75rem,1.6rem+3.2vw,4.5rem)] max-lg:mb-4 max-md:hidden">
        {title}
      </h1>
      {children}
    </div>
  );
}

async function SearchResults({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const now = new Date();
  const search = parseRentalSearch(params, now);
  const period = search.kind === "valid" ? { start: search.start, end: search.end } : undefined;
  const { fuel, category, transmission } = search.kind === "invalid" ? {} : search;

  const session = await getSession(); // a discount can be reserved for this customer
  const [t, ts, locale, format, options, vehicles, discounts] = await Promise.all([
    getTranslations("Cars"),
    getTranslations("Search"),
    getLocale(),
    getFormatter(),
    listFleetOptions(),
    // Every car free on the dates: the filters sort them in the browser (fleet-search.tsx).
    listAvailableVehicles({ period }),
    listActiveDiscounts(session?.user.id ?? null, now),
  ]);
  const ratings = await getRatingSummaries(vehicles.map((v) => v.id));

  // Carry the dates to the detail page so it can show the same total.
  const query = new URLSearchParams(
    ["start", "startTime", "end", "endTime"].flatMap((k) => {
      const v = params[k];
      return typeof v === "string" && v ? [[k, v]] : [];
    }),
  ).toString();

  const short = (d: Date) =>
    `${format.dateTime(d, { weekday: "short", day: "numeric", month: "short" })}, ${agencyDayAndTime(d).time}`;
  const day = (d: Date) => format.dateTime(d, { weekday: "short", day: "numeric", month: "short" });
  const numbers = Array.from({ length: vehicles.length + 1 }, (_, count) => count);
  const empty = vehicles.length === 0;

  const card = (v: (typeof vehicles)[number]) => {
    const quote = period && quoteRental(v, period, discountsForVehicle(discounts, v));
    return (
      <VehicleCard
        href={query ? `/cars/${v.id}?${query}` : `/cars/${v.id}`}
        name={`${v.brand} ${v.model}`}
        category={t(`category.${v.category}`)}
        kind={v.category}
        imageUrl={v.imageUrl}
        sizes="(min-width: 1280px) 22vw, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 120px"
        specs={t("specLine", {
          transmission: t(`transmission.${v.transmission}`),
          fuel: t(`fuel.${v.fuel}`).toLocaleLowerCase(locale),
          seats: t("seats", { count: v.seats }),
        })}
        // Dates chosen: the total is what matters; the daily rate goes underneath.
        price={formatCents(format, quote ? quote.totalCents : v.dailyRateCents)}
        compactOnPhone
        phoneNote={t("perDay", { price: formatCents(format, v.dailyRateCents) })}
        priceNote={
          quote
            ? [
                ts("forDays", { days: quote.days }),
                t("perDay", { price: formatCents(format, v.dailyRateCents) }),
                ...(quote.discount ? [ts("discounted", { percent: quote.discount.percent })] : []),
              ].join(", ")
            : t("dayUnit")
        }
      >
        <RatingSummaryView summary={ratings.get(v.id)} />
      </VehicleCard>
    );
  };

  return (
    <FleetSearch
      cars={vehicles}
      initial={{ category: category ?? "", fuel: fuel ?? "", transmission: transmission ?? "" }}
      labels={{
        dates: ts("dates"),
        chooseDates: ts("chooseDate"),
        editDates: ts("editDates"),
        confirmDates: ts("confirmDates"),
        filter: ts("filter"),
        filters: ts("filters"),
        close: ts("close"),
        clear: ts("clear"),
        clearAll: ts("clearAll"),
        update: ts("update"),
        loading: ts("loading"),
        noMatchTitle: ts("noMatch.title"),
        noMatchText: ts(period ? "noMatch.text" : "noMatch.textNoDates"),
        noMatchShort: ts("noMatch.short"),
        counts: numbers.map((count) => ts(period ? "results" : "fleetCount", { count })),
        see: numbers.map((count) => ts("see", { count })),
      }}
    >
      <Head title={t("title")}>
        <FleetDates action={getPathname({ href: "/cars", locale })}>
          <RentalSearchForm variant="fleet" values={params as SearchValues} />
        </FleetDates>
      </Head>
      <FleetBar period={period ? [short(period.start), short(period.end)] : null} />

      <div className="grid gap-6 pt-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10 lg:pt-8">
        <aside aria-label={ts("filters")} className="max-lg:contents">
          {/* Only values present in the fleet are offered (see listFleetOptions). */}
          <FleetFilters
            groups={[
              {
                key: "category",
                legend: ts("category"),
                all: ts("all"),
                values: VEHICLE_CATEGORIES.filter((c) => options.some((o) => o.category === c)).map(
                  (c) => [c, t(`category.${c}`)],
                ),
              },
              {
                key: "fuel",
                legend: ts("fuel"),
                all: ts("all"),
                values: FUEL_TYPES.filter((f) => options.some((o) => o.fuel === f)).map((f) => [
                  f,
                  t(`fuel.${f}`),
                ]),
              },
              {
                key: "transmission",
                legend: ts("transmission"),
                all: ts("all"),
                values: TRANSMISSIONS.filter((g) => options.some((o) => o.transmission === g)).map(
                  (g) => [g, t(`transmission.${g}`)],
                ),
              },
            ]}
          />
        </aside>

        <section aria-label={t("listHeading")} className="min-w-0 space-y-3 sm:space-y-5">
          {search.kind === "invalid" && (
            <p role="alert" className="text-danger font-medium">
              {ts(`errors.${search.error}`)}
            </p>
          )}
          {/* The cards are h3: their section heading, for the outline on every screen size. */}
          {!empty && <h2 className="sr-only">{t("listHeading")}</h2>}
          {empty && period ? (
            <NoCar period={period} now={now} day={day} />
          ) : empty ? (
            <p>{t("empty")}</p>
          ) : (
            <FleetResults cars={vehicles.map((v) => ({ id: v.id, option: v, card: card(v) }))} />
          )}
        </section>
      </div>
    </FleetSearch>
  );
}

/** No car at all on these dates: the nearest dates that have some, and the agency's number. */
async function NoCar({
  period,
  now,
  day,
}: {
  period: { start: Date; end: Date };
  now: Date;
  day: (d: Date) => string;
}) {
  const [t, others, legal] = await Promise.all([
    getTranslations("Search.none"),
    suggestFreePeriods(period, onlineEarliestStart(now)),
    getLegalInfo(),
  ]);
  const query = (p: { start: Date; end: Date }) => {
    const from = agencyDayAndTime(p.start);
    const to = agencyDayAndTime(p.end);
    return { start: from.day, startTime: from.time, end: to.day, endTime: to.time };
  };
  return (
    <section
      role="status"
      className="bg-surface rounded-panel flex flex-col items-start gap-4 px-5 py-6 sm:gap-5 sm:p-12"
    >
      <LineIcon name="calendar" className="text-link size-9 sm:size-11" />
      <h2 className="font-display text-3xl sm:text-[2.75rem]">{t("title")}</h2>
      <p className="sm:text-lg">
        {t("text", { from: day(period.start), to: day(period.end) })}
        {others.length > 0 && ` ${t("alternatives")}`}
      </p>
      {others.length > 0 && (
        <ul className="flex w-full flex-wrap gap-3">
          {others.map((o) => (
            <li key={o.start.getTime()} className="max-sm:w-full">
              <FleetPeriodLink
                period={query(o)}
                className={`${BUTTON_SECONDARY} min-h-16 w-full justify-between gap-5 px-5 py-2 text-left`}
              >
                <span>
                  <span className="block">
                    {t("range", { from: day(o.start), to: day(o.end) })}
                  </span>
                  <span className="text-success mt-1 block text-sm font-medium">
                    {t("count", { count: o.count })}
                  </span>
                </span>
                <LineIcon name="arrowRight" className="size-5" />
              </FleetPeriodLink>
            </li>
          ))}
        </ul>
      )}
      {legal.phone && (
        <p className="text-muted text-[0.9375rem]">
          {t("fixed")}{" "}
          <a
            href={`tel:${legal.phone.replace(/[^+\d]/g, "")}`}
            className="text-link inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            {t("call", { phone: legal.phone })}
          </a>
        </p>
      )}
    </section>
  );
}
