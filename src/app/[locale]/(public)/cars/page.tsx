import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { RentalSearchForm, type SearchValues } from "@/components/rental-search-form";
import { Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { parseRentalSearch } from "@/lib/rental-search";
import { listAvailableVehicles, listFleetOptions } from "@/server/vehicles";

export async function generateMetadata() {
  const t = await getTranslations("Cars");
  return { title: t("title") };
}

export default async function CarsPage({ searchParams }: PageProps<"/[locale]/cars">) {
  const t = await getTranslations("Cars");
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Suspense fallback={<Loading />}>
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
  const { fuel, category } = search.kind === "invalid" ? {} : search;

  const [t, ts, format, options, vehicles] = await Promise.all([
    getTranslations("Cars"),
    getTranslations("Search"),
    getFormatter(),
    listFleetOptions(),
    listAvailableVehicles({ fuel, category, period }),
  ]);

  // Carry the dates to the detail page so it can show the same total.
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (typeof v === "string" && v ? [[k, v]] : [])),
  ).toString();

  return (
    <>
      <RentalSearchForm variant="bar" options={options} values={params as SearchValues} />

      {search.kind === "invalid" && (
        <p role="alert" className="text-danger text-sm">
          {ts(`errors.${search.error}`)}
        </p>
      )}

      <p role="status" className="text-muted text-sm tracking-widest uppercase">
        {search.kind === "valid"
          ? ts("results", { count: vehicles.length })
          : ts("fleetCount", { count: vehicles.length })}
      </p>

      {vehicles.length === 0 ? (
        <p>{search.kind === "valid" ? ts("noneOnDates") : t("empty")}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles.map((v) => (
            <li key={v.id} className="hover:bg-surface rounded border p-4 transition-colors">
              <Link
                href={query ? `/cars/${v.id}?${query}` : `/cars/${v.id}`}
                className="block space-y-1"
              >
                <p className="text-muted text-xs tracking-widest uppercase">
                  {t(`category.${v.category}`)} · {t(`fuel.${v.fuel}`)}
                </p>
                <p className="font-semibold">
                  {v.brand} {v.model}
                </p>
                <p className="text-muted text-sm">
                  {t("seats", { count: v.seats })} · {t(`transmission.${v.transmission}`)}
                </p>
                <p>{t("perDay", { price: formatCents(format, v.dailyRateCents) })}</p>
                {search.kind === "valid" && (
                  <p className="font-semibold">
                    {ts("total", {
                      price: formatCents(format, v.dailyRateCents * search.days),
                      days: search.days,
                    })}
                  </p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
