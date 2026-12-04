import { useFormatter, useTranslations } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { AgencyLocation } from "@/components/agency-location";
import { FleetCarousel } from "@/components/fleet-carousel";
import { HeroPhoto } from "@/components/home-background";
import { RatingSummaryView } from "@/components/rating-summary";
import { EXPRESS_FORM_ID, RentalSearchForm } from "@/components/rental-search-form";
import { ScrollCue } from "@/components/scroll-cue";
import { SectionHead } from "@/components/section-head";
import { StickySearchBar } from "@/components/sticky-search-bar";
import { ACTION_LINK, BUTTON_PRIMARY, LABEL } from "@/components/ui";
import { VehicleCard } from "@/components/vehicle-card";
import { Link, redirect } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { agencyDayAndTime, defaultSearchPeriod } from "@/lib/rental-search";
import { getSession } from "@/server/auth";
import { getRatingSummaries } from "@/server/ratings";
import { isAdmin, isDeveloper } from "@/server/roles";
import { listShowcase } from "@/server/vehicles";

/**
 * Staff opening the site land in their space (owner request): the back office, or the developer
 * space. The public pages stay reachable from the header ("Voitures"). Customers see the home.
 */
async function StaffToBackOffice() {
  const session = await getSession();
  if (!session) return null;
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

export default function HomePage() {
  const t = useTranslations("Home");
  const ts = useTranslations("Search");

  return (
    <>
      <Suspense fallback={null}>
        <StaffToBackOffice />
      </Suspense>
      {/* The showroom (DESIGN.md, "Plein phare"): full width, right under the night header, out
          of <main>'s column. The search panel sits on the photo; the title follows on an orange
          band in heavy capitals. The suggested dates depend on the current time (request data,
          hence Suspense); the empty form shows first and works the same.
          Photo and band fill the first screen together (owner request): the band ends on the
          screen's bottom edge, the photo takes whatever height is left. */}
      <div className="mx-[calc(50%-50vw)] -mt-8 flex min-h-[calc(100svh-3.75rem-1px)] flex-col">
        {/* The search panel sits in the middle of the photo, where the eye lands first (owner
            request); equal room above and below, enough for the place caption at the foot. */}
        <section className="bg-inverse relative flex flex-1 flex-col justify-center">
          <HeroPhoto place={t("photoPlace")} />
          <div className="wrap relative py-12 md:py-16">
            <Suspense fallback={<RentalSearchForm variant="express" />}>
              <ExpressSearch />
            </Suspense>
          </div>
        </section>

        {/* Bottom room on md+: the scroll cue sits over the band's foot. */}
        <section className="bg-primary text-primary-foreground py-10 text-center md:pt-14 md:pb-28">
          <div className="wrap">
            <p className={`${LABEL} mb-4`}>{t("tag")}</p>
            <h1 className="mx-auto max-w-[18ch] text-[clamp(2.75rem,1.1rem+5.4vw,6.5rem)]">
              {/* Two tones, so the line reads in two short beats (owner request): the end in mango
                  on a slanted ink band, the italic of the reference without an italic face.
                  Never white or mango straight on the orange: both fail contrast there. */}
              {t.rich("title", {
                em: (chunks) => (
                  <em className="bg-inverse text-inverse-accent mt-[0.1em] inline-block -skew-x-8 px-[0.2em] pt-[0.08em] pb-[0.02em]">
                    {chunks}
                  </em>
                ),
              })}
            </h1>
            <p className="mx-auto mt-4 max-w-[48ch] text-base font-medium md:text-lg">
              {t("subtitle")}
            </p>
          </div>
        </section>
      </div>

      {/* Once the panel has scrolled away, the dates stay editable in a bar under the header. */}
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

      {/* "Discover": a mouse whose wheel rolls, at the screen's foot, until the visitor scrolls. */}
      <ScrollCue label={t("scrollCue")} target="facts" />

      <Facts />

      <section className="reveal pt-8 md:pt-12">
        {/* Fallback keeps roughly the carousel's height so the page does not jump. */}
        <Suspense fallback={<div className="h-[34rem]" />}>
          <Fleet />
        </Suspense>
      </section>

      {/* Two feature cards side by side: how it works (dark), where the agency is (orange). The
          agency card is left out in production until its address is known: the steps then
          take the whole row. */}
      {/* Each card rises in as it enters the screen, the second one a beat later. */}
      <div className="*:reveal flex flex-col gap-5 pt-16 md:pt-24 lg:flex-row [&>*:nth-child(2)]:[--reveal-step:1]">
        <HowItWorks />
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
    { icon: ICONS.clock, value: t("online.value"), label: t("online.label") },
    {
      icon: ICONS.receipt,
      value: formatCents(format, RENTAL_POLICY.bookingFeeCents),
      label: t("fees.label"),
    },
    { icon: ICONS.road, value: t("mileage.value"), label: t("mileage.label") },
    {
      icon: ICONS.id,
      value: t("age.value", { age: RENTAL_POLICY.minDriverAge }),
      label: t("age.label", { years: RENTAL_POLICY.minLicenseYears }),
    },
  ];
  return (
    <dl
      id="facts"
      className="grid scroll-mt-20 grid-cols-2 gap-x-6 gap-y-8 py-12 md:grid-cols-4 md:py-16"
    >
      {facts.map((f, i) => (
        // One after the other, left to right, as the row enters the screen.
        <div key={f.label} className={`reveal flex flex-col gap-2 ${REVEAL_STEP[i]}`}>
          {/* Label first for screen readers (dt before dd), value first visually. */}
          <dt className="text-muted order-2 max-w-[24ch] text-sm">{f.label}</dt>
          <dd className="order-1 flex items-center gap-3">
            <Icon d={f.icon} />
            <span className="font-display text-[clamp(2rem,1.4rem+1.8vw,3rem)] tabular-nums">
              {f.value}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The three steps of a rental, on a white feature card ringed in orange (owner's choice: orange
 * and white, no grey), with slanted step badges in the dense orange that reads on white.
 */
function HowItWorks() {
  const t = useTranslations("Home.steps");
  const tf = useTranslations("Home.fleet");
  const steps = (["dates", "book", "pay"] as const).map((key) => ({
    key,
    title: t(`${key}.title`),
    text: t(`${key}.text`),
  }));
  return (
    <section className="bg-background text-foreground rounded-panel border-primary border-2 p-6 sm:p-10 lg:flex-[1.45]">
      <p className={`${LABEL} text-link`}>{t("label")}</p>
      <h2 className="font-display mt-2 max-w-[16ch] text-[clamp(2.25rem,1.5rem+2.6vw,3.75rem)]">
        {t("title")}
      </h2>
      <ol className="mt-8 grid gap-6 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.key}>
            <span
              aria-hidden="true"
              className="badge-slant font-display text-link inline-block px-3 py-1 text-2xl"
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3 className="mt-4 text-lg font-semibold">{s.title}</h3>
            <p className="text-muted mt-1 text-sm">{s.text}</p>
          </li>
        ))}
      </ol>
      <p className="mt-8">
        <Link href="/cars" className={BUTTON_PRIMARY}>
          {tf("seeAll")}
          <span aria-hidden="true">→</span>
        </Link>
      </p>
    </section>
  );
}

/** What is free in the next 24 h; a card opens the vehicle page. */
async function Fleet() {
  await connection(); // availability and "now" are read at request time
  const now = new Date();
  const period = { start: now, end: new Date(now.getTime() + 86_400_000) };
  const [t, tc, format, free] = await Promise.all([
    getTranslations("Home"),
    getTranslations("Cars"),
    getFormatter(),
    listShowcase(period),
  ]);

  const header = (
    <SectionHead
      ruled={false}
      label={t("fleet.label")}
      title={t("carouselTitle")}
      intro={t("fleet.intro")}
    />
  );
  const seeAll = (
    <p className="mt-8">
      <Link href="/cars" className={ACTION_LINK}>
        {t("fleet.seeAll")}
        <span aria-hidden="true">→</span>
      </Link>
    </p>
  );

  if (free.length === 0) {
    return (
      <>
        {header}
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
            specs={[
              tc("seats", { count: v.seats }),
              tc(`transmission.${v.transmission}`),
              tc(`fuel.${v.fuel}`),
            ]}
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

/** Stagger of the facts row (--reveal-step, globals.css), as whole class names for Tailwind. */
const REVEAL_STEP = ["", "[--reveal-step:1]", "[--reveal-step:2]", "[--reveal-step:3]"];

/** Line icons of the facts row (24 px grid, stroke = currentColor). */
const ICONS = {
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  road: "M8 3 4 21M16 3l4 18M12 4v3M12 11v3M12 18v2",
  id: "M3 6h18v12H3zM7 10h4M7 14h6M15 10h2v4h-2z",
};

function Icon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="text-link size-8 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
