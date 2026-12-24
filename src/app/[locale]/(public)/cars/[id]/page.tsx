import { notFound } from "next/navigation";
import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BackToListLink } from "@/components/back-to-list-link";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { Loading } from "@/components/loading";
import { PhoneBar } from "@/components/phone-bar";
import { PHONE_BACK } from "@/components/ui";
import { RatingSummaryView } from "@/components/rating-summary";
import { RentalSearchForm, type SearchValues } from "@/components/rental-search-form";
import { VehicleImage } from "@/components/vehicle-image";
import { VehicleQuote } from "@/components/vehicle-quote";
import { periodQuery } from "@/lib/booking-link";
import { formatCents } from "@/lib/money";
import { onlinePeriodError } from "@/lib/online-booking-limits";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { parseRentalSearch } from "@/lib/rental-search";
import { getSession } from "@/server/auth";
import { listVehicleDiscounts } from "@/server/discounts";
import { getRatingSummaries } from "@/server/ratings";
import { listVehicleOptions } from "@/server/rental-options";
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
  const [summaries, free, discounts, options] = await Promise.all([
    getRatingSummaries([vehicle.id]),
    search.kind === "valid"
      ? isVehicleFree(vehicle.id, search, undefined, { readOnly: true })
      : null,
    listVehicleDiscounts(vehicle, session?.user.id ?? null, new Date()),
    listVehicleOptions(vehicle.id),
  ]);
  const rating = summaries.get(vehicle.id);

  // Characteristics as a definition list: that is what they are.
  const specs: { icon: LineIconName; term: string; value: string }[] = [
    { icon: "seats", term: t("spec.seats"), value: t("seats", { count: vehicle.seats }) },
    {
      icon: "gearbox",
      term: t("spec.transmission"),
      value: t(`transmission.${vehicle.transmission}`),
    },
    { icon: "fuel", term: t("spec.fuel"), value: t(`fuel.${vehicle.fuel}`) },
    // The agency may keep a car's age to itself (Vehicle.showYear, D37).
    ...(vehicle.showYear
      ? [{ icon: "calendar" as const, term: t("spec.year"), value: String(vehicle.year) }]
      : []),
    ...(RENTAL_POLICY.unlimitedMileage
      ? [{ icon: "road" as const, term: t("spec.mileage"), value: t("unlimitedKm") }]
      : []),
  ];
  const daily = formatCents(format, vehicle.dailyRateCents);

  return (
    <article>
      <PhoneBar
        title={t("back")}
        backLink={
          <BackToListLink className={PHONE_BACK} label={t("back")}>
            <LineIcon name="arrowLeft" />
          </BackToListLink>
        }
      />
      <p className="mb-5 max-md:hidden">
        <BackToListLink className="text-link inline-flex min-h-11 items-center gap-2 font-semibold hover:underline">
          <LineIcon name="arrowLeft" className="size-5" />
          {t("back")}
        </BackToListLink>
      </p>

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
          options={options}
          media={
            // The car on the showroom floor, under its name in heavy capitals. Phones: the floor
            // runs from edge to edge, right under the top bar, with the daily rate in the corner.
            <header className="bg-surface md:rounded-panel max-md:mx-[calc(50%-50vw)] max-md:px-5 max-md:pt-5 max-md:pb-3 md:p-10">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-muted max-md:sr-only">{t(`category.${vehicle.category}`)}</p>
                  <h1 className="mt-1">
                    <span className="block text-[clamp(1.75rem,1.2rem+2vw,3rem)]">
                      {vehicle.brand}
                    </span>
                    <span className="block text-[clamp(3.75rem,2rem+6vw,8rem)] leading-[0.85] break-words">
                      {vehicle.model}
                    </span>
                  </h1>
                </div>
                <p className="shrink-0 pt-6 text-right lg:hidden">
                  <span className="font-display block text-[2.5rem] leading-none">{daily}</span>
                  <span className="text-muted text-sm">{t("dayUnit")}</span>
                </p>
              </div>
              {rating && (
                <div className="mt-3 space-y-1">
                  <RatingSummaryView summary={rating} />
                  <p className="text-muted max-w-prose text-sm">{t("rating.verified")}</p>
                </div>
              )}
              <div className="mx-auto mt-3 max-w-[46rem]">
                <VehicleImage
                  src={vehicle.imageUrl}
                  sizes="(min-width: 1024px) 46rem, 95vw"
                  priority
                  bare
                  kind={vehicle.category}
                />
              </div>
            </header>
          }
          specs={
            <section aria-labelledby="specs">
              <h2 id="specs" className="font-display text-[2rem] sm:text-[2.5rem]">
                {t("specs")}
              </h2>
              <dl className="mt-4 grid grid-cols-2 border-t sm:grid-cols-3">
                {specs.map((s) => (
                  <div
                    key={s.term}
                    className="flex min-h-15 items-center gap-3 border-b py-3 pr-3 sm:text-lg"
                  >
                    <LineIcon name={s.icon} className="text-link size-6" />
                    <dt className="sr-only">{s.term}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          }
          deposit={
            <section className="bg-surface rounded-card flex flex-wrap items-center gap-x-6 gap-y-2 p-5 sm:flex-nowrap sm:p-7">
              <p className="font-display shrink-0 text-[2.75rem] tabular-nums sm:text-[3.25rem]">
                {formatCents(format, vehicle.depositCents)}
              </p>
              <div>
                <h2 className="font-display text-[1.75rem]">{t("depositTitle")}</h2>
                <p className="text-muted mt-1.5">{t("depositText")}</p>
              </div>
            </section>
          }
        >
          <RentalSearchForm
            variant="vehicle"
            vehiclePath={`/cars/${vehicle.id}`}
            values={query as SearchValues}
          />
        </VehicleQuote>
      </NextIntlClientProvider>
    </article>
  );
}
