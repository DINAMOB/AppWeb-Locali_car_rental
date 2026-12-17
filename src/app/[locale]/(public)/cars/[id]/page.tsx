import { notFound } from "next/navigation";
import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BackToListLink } from "@/components/back-to-list-link";
import { Loading } from "@/components/loading";
import { RatingSummaryView } from "@/components/rating-summary";
import { RentalSearchForm, type SearchValues } from "@/components/rental-search-form";
import { ACTION_LINK, INFO_TERM, INFO_VALUE, LABEL } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { VehicleQuote } from "@/components/vehicle-quote";
import { periodQuery } from "@/lib/booking-link";
import { formatCents } from "@/lib/money";
import { onlinePeriodError } from "@/lib/online-booking-limits";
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
      <p className="mb-6">
        <BackToListLink className={ACTION_LINK}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </BackToListLink>
      </p>

      {/* The showroom: category, the name in heavy capitals, the rating. */}
      <header className="space-y-3">
        <p className={`${LABEL} text-link`}>{t(`category.${vehicle.category}`)}</p>
        <h1 className="text-[clamp(2.75rem,1.6rem+3.6vw,5.5rem)]">
          {vehicle.brand} <em className="text-link">{vehicle.model}</em>
        </h1>
        <div className="space-y-1">
          <RatingSummaryView summary={rating} />
          {rating && <p className="text-muted text-xs">{t("rating.verified")}</p>}
        </div>
      </header>

      {/* A real page rather than a dialog: a customer opens two and compares. Laptop: the large
          photo and the characteristics on the left, the price and the dates in a column on the
          right that stays in view. Phone: photo and characteristics side by side, then the dates and
          the price. */}
      <div className="mt-6 grid items-start gap-6 sm:mt-8 sm:gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:gap-y-6 xl:gap-x-16">
        {/* Below lg the characteristics sit beside the photo (owner request: seen at a glance,
            not after a long scroll), as a short list; from lg the photo is wide and they become
            chips under it. A definition list, which is what they are. */}
        <div className="grid min-w-0 grid-cols-2 items-center gap-4 sm:gap-8 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block">
          <VehicleImage
            src={vehicle.imageUrl}
            sizes="(min-width: 1024px) 55vw, 50vw"
            priority
            wide
            kind={vehicle.category}
          />
          <dl className="min-w-0 space-y-1.5 text-sm sm:text-base lg:mt-6 lg:flex lg:flex-wrap lg:gap-2 lg:space-y-0">
            {specs.map((s) => (
              <div
                key={s.term}
                className="lg:border-field flex items-baseline gap-2 lg:min-h-11 lg:rounded-full lg:border lg:px-4 lg:py-2"
              >
                <dt className={INFO_TERM}>{s.term}</dt>
                <dd className={`${INFO_VALUE} tabular-nums`}>{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Booking happens on its own page: pre-contract summary, driver check, terms. Above
            the photo when a date picker opens (z-30). */}
        <div className="min-w-0 lg:sticky lg:top-20 lg:z-30 lg:col-start-2 lg:row-span-2 lg:row-start-1">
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
              limit={search.kind === "valid" ? onlinePeriodError(search, new Date()) : null}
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
