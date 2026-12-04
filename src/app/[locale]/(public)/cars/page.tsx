import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { RatingSummaryView } from "@/components/rating-summary";
import { RentalSearchForm, type SearchValues } from "@/components/rental-search-form";
import { SectionHead } from "@/components/section-head";
import { LABEL } from "@/components/ui";
import { VehicleCard } from "@/components/vehicle-card";
import { discountsForVehicle } from "@/lib/discount";
import { formatCents } from "@/lib/money";
import { quoteRental } from "@/lib/rental-quote";
import { parseRentalSearch } from "@/lib/rental-search";
import { getSession } from "@/server/auth";
import { listActiveDiscounts } from "@/server/discounts";
import { getRatingSummaries } from "@/server/ratings";
import { listAvailableVehicles, listFleetOptions } from "@/server/vehicles";

export async function generateMetadata() {
  const t = await getTranslations("Cars");
  return { title: t("title") };
}

export default async function CarsPage({ searchParams }: PageProps<"/[locale]/cars">) {
  const t = await getTranslations("Cars");
  return (
    <section className="space-y-8">
      <SectionHead as="h1" compact label={t("label")} title={t("title")} />
      <Suspense fallback={<Loading variant="cards" />}>
        <SearchResults searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function SearchResults({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/cars">["searchParams"];
}) {
  const params = await searchParams;
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const search = parseRentalSearch(params, new Date());
  const period = search.kind === "valid" ? { start: search.start, end: search.end } : undefined;
  const { fuel, category, transmission } = search.kind === "invalid" ? {} : search;

  const session = await getSession(); // a discount can be reserved for this customer
  const [t, ts, format, options, vehicles, discounts] = await Promise.all([
    getTranslations("Cars"),
    getTranslations("Search"),
    getFormatter(),
    listFleetOptions(),
    listAvailableVehicles({ fuel, category, transmission, period }),
    listActiveDiscounts(session?.user.id ?? null, new Date()),
  ]);
  const quoteOf = (v: (typeof vehicles)[number]) =>
    period && quoteRental(v, period, discountsForVehicle(discounts, v));

  const ratings = await getRatingSummaries(vehicles.map((v) => v.id));

  // Carry the dates to the detail page so it can show the same total.
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (typeof v === "string" && v ? [[k, v]] : [])),
  ).toString();

  // From lg: search and filters in a sticky column on the left, results on the right.
  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-8">
      {/* Sticky under the sticky header (3.75rem). */}
      <aside className="lg:sticky lg:top-20 lg:z-30 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:border-r lg:pr-6">
        <RentalSearchForm variant="sidebar" options={options} values={params as SearchValues} />
      </aside>

      <div className="min-w-0 space-y-4">
        {search.kind === "invalid" && (
          <p role="alert" className="text-danger text-sm">
            {ts(`errors.${search.error}`)}
          </p>
        )}

        {/* No dates yet: the price shown is per day and every car is listed, booked or not. */}
        {search.kind === "none" && (
          <p className="border-accent bg-surface rounded-card border-l-4 p-3 text-sm">
            {t("pickDates")}
          </p>
        )}

        <p role="status" className={`${LABEL} text-muted`}>
          {search.kind === "valid"
            ? ts("results", { count: vehicles.length })
            : ts("fleetCount", { count: vehicles.length })}
        </p>

        {vehicles.length === 0 ? (
          <p>{search.kind === "valid" ? ts("noneOnDates") : t("empty")}</p>
        ) : (
          // Auto-fill: as many 15rem columns as fit, whatever the screen (3 on a laptop).
          <>
            {/* The cards are h3: their section heading, for the outline on every screen size. */}
            <h2 className="sr-only">{t("listHeading")}</h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(15rem,100%),1fr))] gap-x-6 gap-y-3 sm:gap-y-10">
              {vehicles.map((v) => {
                const quote = quoteOf(v);
                return (
                  <li key={v.id}>
                    <VehicleCard
                      href={query ? `/cars/${v.id}?${query}` : `/cars/${v.id}`}
                      name={`${v.brand} ${v.model}`}
                      category={t(`category.${v.category}`)}
                      kind={v.category}
                      imageUrl={v.imageUrl}
                      sizes="(min-width: 1280px) 25vw, (min-width: 1024px) 35vw, (min-width: 700px) 50vw, 100vw"
                      specs={[
                        t("seats", { count: v.seats }),
                        t(`transmission.${v.transmission}`),
                        t(`fuel.${v.fuel}`),
                      ]}
                      // Dates chosen: the total is what matters; the daily rate goes underneath.
                      price={formatCents(format, quote ? quote.totalCents : v.dailyRateCents)}
                      compactOnPhone
                      facts={[
                        t("deposit", { amount: formatCents(format, v.depositCents) }),
                        t("unlimitedKm"),
                      ]}
                      priceNote={
                        quote
                          ? [
                              ts("forDays", { days: quote.days }),
                              t("perDay", { price: formatCents(format, v.dailyRateCents) }),
                              ...(quote.discount
                                ? [ts("discounted", { percent: quote.discount.percent })]
                                : []),
                            ].join(" · ")
                          : t("dayUnit")
                      }
                    >
                      <RatingSummaryView summary={ratings.get(v.id)} />
                    </VehicleCard>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
