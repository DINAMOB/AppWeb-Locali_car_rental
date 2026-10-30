import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { RatingSummaryView } from "@/components/rating-summary";
import { RentalSearchForm, type SearchValues } from "@/components/rental-search-form";
import { ACTION_LINK, BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { Link } from "@/i18n/navigation";
import { periodQuery } from "@/lib/booking-link";
import { formatCents } from "@/lib/money";
import { parseRentalSearch } from "@/lib/rental-search";
import { getRatingSummaries } from "@/server/ratings";
import { getActiveVehicle, isVehicleFree } from "@/server/vehicles";

type Props = PageProps<"/[locale]/cars/[id]">;

export default function CarPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <CarDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CarDetail({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const search = parseRentalSearch(query, new Date());
  const [t, ts, tb, format, vehicle] = await Promise.all([
    getTranslations("Cars"),
    getTranslations("Search"),
    getTranslations("Booking"),
    getFormatter(),
    getActiveVehicle(id),
  ]);
  if (!vehicle) notFound();
  const [summaries, free] = await Promise.all([
    getRatingSummaries([vehicle.id]),
    search.kind === "valid" ? isVehicleFree(vehicle.id, search) : null,
  ]);
  const rating = summaries.get(vehicle.id);
  const daily = formatCents(format, vehicle.dailyRateCents);

  // Characteristics as a definition list: that is what they are.
  const specs = [
    { term: t("spec.year"), value: vehicle.year },
    { term: t("spec.seats"), value: vehicle.seats },
    { term: t("spec.transmission"), value: t(`transmission.${vehicle.transmission}`) },
    { term: t("spec.fuel"), value: t(`fuel.${vehicle.fuel}`) },
    { term: t("spec.deposit"), value: formatCents(format, vehicle.depositCents) },
  ];

  return (
    <article>
      <p className="mb-8">
        <Link href="/cars" className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </Link>
      </p>

      {/* A real page rather than a dialog: a customer opens two and compares. */}
      <div className="border-foreground grid items-start gap-8 border-t pt-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
        <VehicleImage
          src={vehicle.imageUrl}
          sizes="(min-width: 1024px) 55vw, 100vw"
          priority
          wide
          label={t(`category.${vehicle.category}`)}
        />

        <div>
          <h1 className="text-[clamp(2rem,1.4rem+2.6vw,3.375rem)] leading-[1.1] tracking-tight">
            {vehicle.brand} <em className="text-link">{vehicle.model}</em>
          </h1>
          <div className="mt-4 space-y-1">
            <RatingSummaryView summary={rating} showEmpty />
            <p className="text-muted text-xs">{t("rating.verified")}</p>
          </div>

          <dl className="mt-8 border-t">
            {specs.map((s) => (
              <div key={s.term} className="flex justify-between gap-5 border-b py-3">
                <dt className={`${LABEL} text-muted`}>{s.term}</dt>
                <dd className="text-sm">{s.value}</dd>
              </div>
            ))}
          </dl>

          {/* Dates chosen: the total first, the daily rate under it. */}
          <p className="mt-8 text-[clamp(2.25rem,1.6rem+1.8vw,3.25rem)] leading-none tracking-tight tabular-nums">
            {search.kind === "valid"
              ? formatCents(format, vehicle.dailyRateCents * search.days)
              : daily}
          </p>
          <p className="text-muted mt-2 text-xs">
            {search.kind === "valid"
              ? `${ts("forDays", { days: search.days })} · ${t("perDay", { price: daily })}`
              : t("dayUnit")}
          </p>

          {/* Booking happens on its own page: pre-contract summary, driver check, terms. */}
          {/* Dates chosen right here: the form comes back to this page with them, then the
              price above and the availability below follow. */}
          <div className="mt-8 space-y-4 border-t pt-6">
            <RentalSearchForm
              variant="vehicle"
              vehiclePath={`/cars/${vehicle.id}`}
              values={query as SearchValues}
            />
            {search.kind === "none" && <p className="text-muted text-sm">{tb("chooseDates")}</p>}
            {search.kind === "invalid" && (
              <p role="alert" className="text-danger text-sm">
                {ts(`errors.${search.error}`)}
              </p>
            )}
            {search.kind === "valid" && free && (
              <>
                <p role="status" className="text-sm font-medium">
                  {tb("availableDates")}
                </p>
                <Link
                  href={{ pathname: `/book/${vehicle.id}`, query: periodQuery(query) }}
                  className={`${BUTTON_PRIMARY} w-full`}
                >
                  {t("book")}
                </Link>
              </>
            )}
            {search.kind === "valid" && !free && (
              <>
                <p role="alert" className="text-danger text-sm font-medium">
                  {tb("unavailableDates")}
                </p>
                <Link
                  href={{ pathname: "/cars", query: periodQuery(query) }}
                  className={ACTION_LINK}
                >
                  {tb("seeOthers")}
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
