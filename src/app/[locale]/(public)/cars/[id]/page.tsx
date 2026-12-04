import { notFound } from "next/navigation";
import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BackToListLink } from "@/components/back-to-list-link";
import { Loading } from "@/components/loading";
import { RatingSummaryView } from "@/components/rating-summary";
import { RentalSearchForm, type SearchValues } from "@/components/rental-search-form";
import { ACTION_LINK, INFO_TERM, INFO_VALUE } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { VehicleQuote } from "@/components/vehicle-quote";
import { periodQuery } from "@/lib/booking-link";
import { formatCents } from "@/lib/money";
import { parseRentalSearch } from "@/lib/rental-search";
import { getSession } from "@/server/auth";
import { listVehicleDiscounts } from "@/server/discounts";
import { getRatingSummaries } from "@/server/ratings";
import { getActiveVehicle, isVehicleFree } from "@/server/vehicles";

type Props = PageProps<"/[locale]/cars/[id]">;

/** "Renault Clio": what a search result and the browser tab should show. */
export async function generateMetadata({ params }: Pick<Props, "params">) {
  const vehicle = await getActiveVehicle((await params).id);
  return vehicle ? { title: `${vehicle.brand} ${vehicle.model}` } : {};
}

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
  const [t, format, { Quote }, vehicle] = await Promise.all([
    getTranslations("Cars"),
    getFormatter(),
    getMessages(),
    getActiveVehicle(id),
  ]);
  if (!vehicle) notFound();
  const session = await getSession(); // a discount can be reserved for this customer
  const [summaries, free, discounts] = await Promise.all([
    getRatingSummaries([vehicle.id]),
    search.kind === "valid"
      ? isVehicleFree(vehicle.id, search, undefined, { readOnly: true })
      : null,
    listVehicleDiscounts(vehicle, session?.user.id ?? null, new Date()),
  ]);
  const rating = summaries.get(vehicle.id);

  // Characteristics as a definition list: that is what they are.
  const specs = [
    // The agency may keep a car's age to itself (Vehicle.showYear, D37).
    ...(vehicle.showYear ? [{ term: t("spec.year"), value: vehicle.year }] : []),
    { term: t("spec.seats"), value: vehicle.seats },
    { term: t("spec.transmission"), value: t(`transmission.${vehicle.transmission}`) },
    { term: t("spec.fuel"), value: t(`fuel.${vehicle.fuel}`) },
    { term: t("spec.deposit"), value: formatCents(format, vehicle.depositCents) },
  ];

  return (
    <article>
      <p className="mb-8">
        <BackToListLink className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </BackToListLink>
      </p>

      {/* A real page rather than a dialog: a customer opens two and compares. */}
      <div className="grid items-start gap-8 pt-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
        {/* Laptop: the photo stays in view while the booking column scrolls. */}
        <div className="lg:sticky lg:top-20 lg:z-30">
          <VehicleImage
            src={vehicle.imageUrl}
            sizes="(min-width: 1024px) 55vw, 100vw"
            priority
            wide
            label={t(`category.${vehicle.category}`)}
            kind={vehicle.category}
          />
        </div>

        <div>
          <h1 className="text-[clamp(2.5rem,1.6rem+3vw,4.5rem)]">
            {vehicle.brand} <em className="text-link">{vehicle.model}</em>
          </h1>
          <div className="mt-4 space-y-1">
            <RatingSummaryView summary={rating} />
            {rating && <p className="text-muted text-xs">{t("rating.verified")}</p>}
          </div>

          {/* Small tiles rather than five rows: the booking block comes up sooner. */}
          <dl className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {specs.map((s) => (
              <div key={s.term} className="rounded-card bg-surface px-3 py-2.5">
                <dt className={INFO_TERM}>{s.term}</dt>
                <dd className={`${INFO_VALUE} mt-1`}>{s.value}</dd>
              </div>
            ))}
          </dl>

          {/* Booking happens on its own page: pre-contract summary, driver check, terms. */}
          {/* The root layout sends the browser only a few namespaces: the simulation needs "Quote". */}
          <NextIntlClientProvider messages={{ Quote }}>
            <VehicleQuote
              vehicle={{
                id: vehicle.id,
                dailyRateCents: vehicle.dailyRateCents,
                depositCents: vehicle.depositCents,
                youngDriverDepositCents: vehicle.youngDriverDepositCents,
              }}
              discounts={discounts}
              period={periodQuery(query)}
              search={search}
              free={free}
            >
              <RentalSearchForm
                variant="vehicle"
                vehiclePath={`/cars/${vehicle.id}`}
                values={query as SearchValues}
              />
            </VehicleQuote>
          </NextIntlClientProvider>
        </div>
      </div>
    </article>
  );
}
