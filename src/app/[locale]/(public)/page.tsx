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
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { ACTION_LINK, BUTTON_PRIMARY, LABEL } from "@/components/ui";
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
            <p className={`${LABEL} text-inverse-muted mb-4`}>{t("tag")}</p>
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

      {/* "Discover": at the screen's foot until the visitor scrolls. */}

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

      {/* Two feature cards side by side: how it works, where the agency is. The agency card is
          left out in production until its address is known: the steps then take the whole row.
          Each card rises in as it enters the screen, the second one a beat later. */}
      <div className="*:reveal flex flex-col gap-5 pt-16 md:pt-24 lg:flex-row [&>*:nth-child(2)]:[--reveal-step:1]">
        <HowItWorks />
        <AgencyLocation variant="feature" />
      </div>

      <ClosingCall />
    </>
  );
}

/** Key rental terms, one column each, as a row of promises. Values from RENTAL_POLICY (CGL). */
function Facts() {
  const t = useTranslations("Home.facts");
  const format = useFormatter();
  const facts: { icon: LineIconName; value: string; label: string }[] = [
    { icon: "clock", value: t("online.value"), label: t("online.label") },
    {
      icon: "tag",
      value: formatCents(format, RENTAL_POLICY.bookingFeeCents),
      label: t("fees.label"),
    },
    { icon: "road", value: t("mileage.value"), label: t("mileage.label") },
    {
      icon: "idCard",
      value: t("age.value", { age: RENTAL_POLICY.minDriverAge }),
      label: t("age.label", { years: RENTAL_POLICY.minLicenseYears }),
    },
  ];
  return (
    <dl
      id="facts"
      className="grid scroll-mt-20 grid-cols-2 gap-x-6 gap-y-8 pt-12 md:grid-cols-4 md:pt-16"
    >
      {facts.map((f, i) => (
        <div key={f.label} className={`reveal flex items-start gap-4 ${REVEAL_STEP[i]}`}>
          <LineIcon name={f.icon} className="text-link size-8 shrink-0" />
          {/* Value first visually, label first for screen readers (dt before dd). */}
          <div className="flex flex-col gap-1">
            <dt className="text-muted order-2 text-sm">{f.label}</dt>
            <dd className="font-display order-1 text-[clamp(2rem,1.4rem+1.6vw,3rem)] tabular-nums">
              {f.value}
            </dd>
          </div>
        </div>
      ))}
    </dl>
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
      <SectionHead label={t("label")} title={t("title")} />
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
                <span className="block text-xs">{t("count", { count: c.count })}</span>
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

/** The three steps of a rental, in the order the customer lives them: a white card ringed in orange. */
function HowItWorks() {
  const t = useTranslations("Home.steps");
  const steps = (["dates", "book", "pay"] as const).map((key) => ({
    key,
    title: t(`${key}.title`),
    text: t(`${key}.text`),
  }));
  return (
    <section className="bg-background text-foreground rounded-panel border-accent flex flex-col border-2 p-6 sm:p-10 lg:flex-[1.45]">
      <p className={`${LABEL} text-link`}>{t("label")}</p>
      <h2 className="font-display mt-2 max-w-[16ch] text-[clamp(2.25rem,1.5rem+2.6vw,3.75rem)]">
        {t("title")}
      </h2>
      <ol className="mt-8 grid gap-6 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.key}>
            {/* The list gives the order; the figure is a visual cue. */}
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
    </section>
  );
}

/** Last screen before the footer: one invitation in heavy capitals, the orange kept for the button. */
function ClosingCall() {
  const t = useTranslations("Home.closing");
  const em = (chunks: ReactNode) => <em className="text-link">{chunks}</em>;
  return (
    <section className="reveal mt-16 border-t pt-12 pb-4 md:mt-24 md:pt-16">
      <div className="flex flex-col items-start gap-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-3">
          <h2 className="font-display max-w-[18ch] text-[clamp(2.5rem,1.5rem+3.4vw,4.5rem)] [&_em]:font-[inherit] [&_em]:not-italic">
            {t.rich("title", { em })}
          </h2>
          <p className="text-muted max-w-[44ch] md:text-lg">{t("text")}</p>
        </div>
        <Link href="/cars" className={`${BUTTON_PRIMARY} shrink-0`}>
          {t("button")}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
