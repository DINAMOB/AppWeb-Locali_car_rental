import { useFormatter, useTranslations } from "next-intl";
import { cookies } from "next/headers";
import { StaffToConsole } from "@/components/staff-to-console";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { FleetCarousel } from "@/components/fleet-carousel";
import { AgencyLocation } from "@/components/agency-location";
import { HeroPhoto } from "@/components/home-background";
import { RatingSummaryView } from "@/components/rating-summary";
import { EXPRESS_FORM_ID, RentalSearchForm } from "@/components/rental-search-form";
import { ScrollCue } from "@/components/scroll-cue";
import { StickySearchBar } from "@/components/sticky-search-bar";
import { SectionHead } from "@/components/section-head";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_SECONDARY, EYEBROW } from "@/components/ui";
import { VehicleCard } from "@/components/vehicle-card";
import { Link, redirect } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { agencyDayAndTime, defaultSearchPeriod } from "@/lib/rental-search";
import { getSession } from "@/server/auth";
import { getRatingSummaries } from "@/server/ratings";
import { isAdmin, isDeveloper } from "@/server/roles";
import { listCategoryPrices, listShowcase } from "@/server/vehicles";
import { HOME_VIEW_PARAM } from "@/lib/home-view";
import { VIEW_AS_COOKIE } from "@/lib/client-environment";

/**
 * Staff opening the site land in their space (owner request): the back office, or the developer
 * space. The public pages stay reachable from the header ("Voitures"), and the logo opens the home
 * (?view=site). Customers see the home.
 */
async function StaffToBackOffice({ searchParams }: { searchParams: Props["searchParams"] }) {
  if ((await searchParams)[HOME_VIEW_PARAM] === "site") return null;
  const [session, jar] = await Promise.all([getSession(), cookies()]);
  if (!session) return null;
  // "View as a customer" (D66): the home shows as to a customer.
  if (jar.get(VIEW_AS_COOKIE)?.value === "customer") return null;
  const who = session.user as { role?: string };
  const target = isDeveloper(who) ? "/developer" : isAdmin(who) ? "/admin" : null;
  if (!target) return null;
  return redirect({ href: target, locale: await getLocale() });
}

/** Home search pre-filled: pick-up in two hours, back the next day; no past day offered. */
async function ExpressSearch() {
  await connection();
  const now = new Date();
  return (
    <RentalSearchForm
      variant="express"
      values={defaultSearchPeriod(now)}
      minDay={agencyDayAndTime(now).day}
    />
  );
}

type Props = PageProps<"/[locale]">;

/** Stagger of a row of blocks (--reveal-step, globals.css), as whole class names for Tailwind. */
const REVEAL_STEP = ["", "[--reveal-step:1]", "[--reveal-step:2]", "[--reveal-step:3]"];

/** The line search engines show for the site: absolute, so the "· Locali" suffix is not added. */
export async function generateMetadata() {
  const t = await getTranslations("Home");
  return { title: { absolute: t("searchTitle") } };
}

export default function HomePage({ searchParams }: Props) {
  const t = useTranslations("Home");
  const ts = useTranslations("Search");

  return (
    <>
      {/* A team member is sent to the back office (two separate environments). */}
      <StaffToConsole />
      <Suspense fallback={null}>
        <StaffToBackOffice searchParams={searchParams} />
      </Suspense>
      {/* The showroom (DESIGN.md, "Plein phare"): full width, right under the header, out of
          <main>'s column. The search panel sits in the middle of the photo, where the eye lands
          first; the title follows on the ink band in heavy capitals. Photo and band fill the
          first screen together. The suggested dates depend on the current time (request data,
          hence Suspense); the empty form shows first and works the same. */}
      <div className="mx-[calc(50%-50vw)] -mt-8 flex min-h-[calc(100svh-3.75rem-1px)] flex-col">
        <section className="bg-inverse relative flex flex-1 flex-col justify-center">
          <HeroPhoto place={t("photoPlace")} />
          <div className="wrap relative py-10 md:py-16">
            <Suspense fallback={<RentalSearchForm variant="express" />}>
              <ExpressSearch />
            </Suspense>
          </div>
        </section>

        {/* The manifesto band. Sober palette (D42): ink, light text, the second beat of the
            title in orange (large text, 4.6:1 on ink); the orange stays an accent. Bottom room
            on md+: the scroll cue sits over the band's foot. */}
        <section className="bg-inverse text-inverse-foreground border-accent relative border-t-4 py-10 text-center md:pt-14 md:pb-28">
          <div className="wrap">
            <p className={`${EYEBROW} text-inverse-muted mb-4`}>{t("tag")}</p>
            <h1 className="mx-auto max-w-[18ch] text-[clamp(2.75rem,1.1rem+5.4vw,6.5rem)]">
              {t.rich("title", {
                em: (chunks: ReactNode) => <em className="text-inverse-accent">{chunks}</em>,
              })}
            </h1>
            <p className="text-inverse-muted mx-auto mt-4 max-w-[48ch] text-base font-medium md:text-lg">
              {t("subtitle")}
            </p>
          </div>
          {/* In the band's bottom room, never over the title (owner: it hid the headline). */}
          <ScrollCue label={t("scrollCue")} target="facts" />
        </section>
      </div>

      {/* Once the panel has scrolled away, the dates stay editable in a bar: under the header,
          at the screen's foot on a phone. */}
      <StickySearchBar
        formId={EXPRESS_FORM_ID}
        labels={{
          title: ts("sticky.title"),
          edit: ts("sticky.edit"),
          submit: ts("sticky.submit"),
          pickup: ts("pickup"),
          return: ts("return"),
        }}
      />

      <Facts />

      <Suspense fallback={null}>
        <Categories />
      </Suspense>

      <section className="reveal pt-16 md:pt-24">
        {/* Fallback keeps roughly the carousel's height so the page does not jump. */}
        <Suspense fallback={<div className="h-[34rem]" />}>
          <Fleet />
        </Suspense>
      </section>

      <HowItWorks />

      <div className="reveal pt-16 pb-8 md:pt-24 md:pb-16">
        <AgencyLocation variant="feature" />
      </div>
    </>
  );
}

/** Key rental terms, one column each, as a row of promises. Values from RENTAL_POLICY (CGL). */
function Facts() {
  const t = useTranslations("Home.facts");
  const format = useFormatter();
  const facts = [
    { value: t("online.value"), label: t("online.label") },
    { value: formatCents(format, RENTAL_POLICY.bookingFeeCents), label: t("fees.label") },
    { value: t("mileage.value"), label: t("mileage.label") },
    {
      value: t("age.value", { age: RENTAL_POLICY.minDriverAge }),
      label: t("age.label", { years: RENTAL_POLICY.minLicenseYears }),
    },
  ];
  return (
    <div id="facts" className="mx-[calc(50%-50vw)] scroll-mt-15 border-b">
      <dl className="wrap grid grid-cols-2 gap-x-6 gap-y-7 py-8 md:grid-cols-4 md:py-10">
        {facts.map((f, i) => (
          // Value first visually, label first for screen readers (dt before dd).
          <div key={f.label} className={`reveal flex flex-col gap-1.5 ${REVEAL_STEP[i]}`}>
            <dt className="text-muted order-2 text-sm">{f.label}</dt>
            <dd className="font-display order-1 text-[clamp(2.125rem,1.6rem+1.6vw,3.25rem)] tabular-nums">
              {f.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Shortcuts by vehicle kind, each with its lowest daily rate: a car search in one tap. */
async function Categories() {
  await connection();
  const [t, tc, format, categories] = await Promise.all([
    getTranslations("Home.categories"),
    getTranslations("Cars"),
    getFormatter(),
    listCategoryPrices(),
  ]);
  if (categories.length < 2) return null;
  return (
    <section className="reveal space-y-8 pt-16 md:pt-24">
      <SectionHead ruled={false} title={t("title")} />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {categories.map((c) => (
          <li key={c.category} className="max-sm:last:odd:col-span-2">
            <Link
              href={{ pathname: "/cars", query: { category: c.category } }}
              className="group bg-surface rounded-card hover:shadow-raised flex h-full flex-col gap-3 p-4 transition-shadow md:p-5"
            >
              <LineIcon
                name={c.category}
                className="text-link size-12 transition-transform duration-300 motion-safe:group-hover:translate-x-1 md:size-14"
              />
              <span className="font-display text-2xl">{tc(`category.${c.category}`)}</span>
              <span className="text-muted mt-auto text-sm">
                {t("from", { price: formatCents(format, c.fromCents) })}
                <span className="block">{t("count", { count: c.count })}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What is free in the next 24 h; a card opens the vehicle page. */
async function Fleet() {
  await connection(); // availability and "now" are read at request time
  const now = new Date();
  const period = { start: now, end: new Date(now.getTime() + 86_400_000) };
  const [t, tc, format, locale, free] = await Promise.all([
    getTranslations("Home"),
    getTranslations("Cars"),
    getFormatter(),
    getLocale(),
    listShowcase(period),
  ]);

  const header = <SectionHead ruled={false} title={t("carouselTitle")} intro={t("fleet.intro")} />;
  const seeAll = (
    <p className="mt-8">
      <Link href="/cars" className={`${BUTTON_SECONDARY} max-sm:w-full`}>
        {t("fleet.seeAll")}
        <LineIcon name="arrowRight" className="size-5 max-sm:hidden" />
      </Link>
    </p>
  );

  if (free.length === 0) {
    return (
      <>
        <div className="border-t pt-6">{header}</div>
        <p className="mt-8 text-lg">{t("noneToday")}</p>
        {seeAll}
      </>
    );
  }

  const ratings = await getRatingSummaries(free.map((v) => v.id));

  return (
    <>
      <FleetCarousel
        header={header}
        labels={{ previous: t("fleet.previous"), next: t("fleet.next") }}
      >
        {free.map((v) => (
          <VehicleCard
            key={v.id}
            href={`/cars/${v.id}`}
            name={`${v.brand} ${v.model}`}
            category={tc(`category.${v.category}`)}
            kind={v.category}
            imageUrl={v.imageUrl}
            sizes="(min-width: 1536px) 22vw, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 85vw"
            specs={tc("specLine", {
              transmission: tc(`transmission.${v.transmission}`),
              fuel: tc(`fuel.${v.fuel}`).toLocaleLowerCase(locale),
              seats: tc("seats", { count: v.seats }),
            })}
            price={formatCents(format, v.dailyRateCents)}
            priceNote={tc("dayUnit")}
          >
            <RatingSummaryView summary={ratings.get(v.id)} />
          </VehicleCard>
        ))}
      </FleetCarousel>
      {seeAll}
    </>
  );
}

/** The three steps of a rental, in the order the customer lives them. */
function HowItWorks() {
  const t = useTranslations("Home.steps");
  return (
    <section className="reveal pt-16 md:pt-24">
      <SectionHead ruled={false} title={t("title")} />
      <ol className="mt-8 grid gap-7 md:grid-cols-3 md:gap-10">
        {(["dates", "book", "pay"] as const).map((key, i) => (
          <li key={key} className="border-foreground flex gap-5 border-t-[3px] pt-5">
            {/* The list gives the order; the figure is a visual cue. */}
            <span aria-hidden="true" className="font-display text-link text-[4.5rem] leading-[0.8]">
              {i + 1}
            </span>
            <div>
              <h3 className="text-lg font-semibold">{t(`${key}.title`)}</h3>
              <p className="text-muted mt-1.5 text-[0.9375rem]">{t(`${key}.text`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
