import { useFormatter, useTranslations } from "next-intl";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { FleetCarousel } from "@/components/fleet-carousel";
import { AgencyLocation } from "@/components/agency-location";
import { HomeBackground } from "@/components/home-background";
import { RatingSummaryView } from "@/components/rating-summary";
import { EXPRESS_FORM_ID, RentalSearchForm } from "@/components/rental-search-form";
import { ScrollCue } from "@/components/scroll-cue";
import { StickySearchBar } from "@/components/sticky-search-bar";
import { SectionHead } from "@/components/section-head";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { ACTION_LINK, LABEL, SUBSECTION_TITLE } from "@/components/ui";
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

/**
 * Staff opening the site land in their space (owner request): the back office, or the developer
 * space. The public pages stay reachable from the header ("Voitures"), and the logo opens the home
 * (?view=site). Customers see the home.
 */
async function StaffToBackOffice({ searchParams }: { searchParams: Props["searchParams"] }) {
  if ((await searchParams)[HOME_VIEW_PARAM] === "site") return null;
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

type Props = PageProps<"/[locale]">;

export default function HomePage({ searchParams }: Props) {
  const t = useTranslations("Home");
  const ts = useTranslations("Search");
  const em = (chunks: ReactNode) => <em className="text-inverse-accent">{chunks}</em>;

  return (
    <>
      <Suspense fallback={null}>
        <StaffToBackOffice searchParams={searchParams} />
      </Suspense>
      {/* Full width, right under the header: out of <main>'s column and its top padding.
          Desktop: one screen tall, the booking panel at its centre. Phones: it hugs its
          content, so the search button shows without scrolling. */}
      <section className="bg-inverse text-inverse-foreground relative mx-[calc(50%-50vw)] -mt-8 grid min-h-[30rem] overflow-hidden md:min-h-[calc(100svh-3.75rem)]">
        <HomeBackground />
        <div className="wrap relative z-10 flex flex-col items-center justify-center gap-4 py-6 md:py-12">
          <p className={`${LABEL} bg-inverse self-start px-4 py-2 md:mb-2 md:self-center`}>
            {t("tag")}
          </p>
          <h1 className="max-w-[20ch] text-center text-2xl md:pb-3 md:text-[clamp(2.25rem,1.4rem+3.2vw,4.5rem)] md:leading-[1.06] md:tracking-[-0.03em]">
            {t.rich("title", { em })}
          </h1>
          {/* The suggested dates depend on the current time: request data, hence Suspense. The
              empty form shows first and works the same. */}
          <Suspense fallback={<RentalSearchForm variant="express" />}>
            <ExpressSearch />
          </Suspense>
          <p className="text-inverse-muted max-w-[46ch] text-center text-sm md:mt-3 md:text-xl">
            {t("subtitle")}
          </p>
        </div>
        {/* More below the fold: pinned to the screen's bottom, leaves at the first scroll. */}
        <ScrollCue label={t("scrollCue")} target="facts" />
        {/* Naming the place: the shortest way to say "we are from here". */}
        <p
          className={`${LABEL} text-inverse-muted absolute right-[clamp(1.25rem,6vw,5rem)] bottom-4 z-10 max-md:hidden`}
        >
          {t("photoPlace")}
        </p>
      </section>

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

      <section className="pt-16 md:pt-24">
        {/* Fallback keeps roughly the carousel's height so the page does not jump. */}
        <Suspense fallback={<div className="h-[34rem]" />}>
          <Fleet />
        </Suspense>
      </section>

      {/* A full-width tinted band: breaks the run of white sections and carries the practical
          part (how it works, where to go). */}
      <div className="bg-surface mx-[calc(50%-50vw)] mt-16 md:mt-24">
        <div className="wrap space-y-16 py-16 md:space-y-24 md:py-24">
          <HowItWorks />
          <AgencyLocation variant="full" />
        </div>
      </div>

      <ClosingCall />
    </>
  );
}

/** The three steps of a rental, in the order the customer lives them. */
function HowItWorks() {
  const t = useTranslations("Home.steps");
  const icons: Record<string, LineIconName> = { dates: "calendar", book: "phoneCheck", pay: "key" };
  const steps = (["dates", "book", "pay"] as const).map((key) => ({
    key,
    icon: icons[key],
    title: t(`${key}.title`),
    text: t(`${key}.text`),
  }));
  return (
    <section className="space-y-8">
      <SectionHead label={t("label")} title={t("title")} />
      {/* Cards on the tinted band, joined by a rule on wide screens: a path, read left to right. */}
      <ol className="relative grid gap-4 md:grid-cols-3 md:gap-6">
        <span
          aria-hidden="true"
          className="border-field absolute inset-x-[16%] top-12 hidden border-t border-dashed md:block"
        />
        {steps.map((step, i) => (
          <li
            key={step.key}
            className="bg-background rounded-card shadow-card relative flex gap-4 p-5 md:flex-col md:p-6"
          >
            <span className="relative shrink-0 self-start">
              <span className="bg-surface text-accent grid size-12 place-items-center rounded-full">
                <LineIcon name={step.icon} className="size-6" />
              </span>
              {/* The list gives the order; the figure is a visual cue. */}
              <span
                aria-hidden="true"
                className="bg-selected text-selected-foreground absolute -top-1 -right-1 grid size-5 place-items-center rounded-full text-[0.6875rem] font-semibold tabular-nums"
              >
                {i + 1}
              </span>
            </span>
            <div className="space-y-1">
              <h3 className={SUBSECTION_TITLE}>{step.title}</h3>
              <p className="text-muted text-sm">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Key rental terms. Values come from RENTAL_POLICY, the same rules as the CGL. */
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
  // Rules instead of boxes: vertical between columns, horizontal between the two rows on
  // phones (same cut, turned a quarter).
  return (
    <dl id="facts" className="grid scroll-mt-20 grid-cols-2 border-y md:grid-cols-4">
      {facts.map((f) => (
        <div
          key={f.label}
          className="flex flex-col gap-2 py-4 pr-3 max-md:even:border-l max-md:even:pl-4 max-md:nth-[-n+2]:border-b md:py-8 md:not-first:border-l md:not-first:pl-6"
        >
          <LineIcon name={f.icon} className="text-accent order-first mb-1 size-6 md:size-7" />
          {/* Value first visually, label first for screen readers (dt before dd). */}
          <dt className="text-muted order-2 text-xs">{f.label}</dt>
          <dd className="order-1 text-[clamp(1.75rem,1.2rem+1.6vw,2.75rem)] leading-none tracking-tight tabular-nums">
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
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
        <div className="border-foreground border-t pt-4">{header}</div>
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
    <section className="space-y-8 pt-16 md:pt-24">
      <SectionHead label={t("label")} title={t("title")} />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {categories.map((c) => (
          <li key={c.category} className="max-sm:last:odd:col-span-2">
            <Link
              href={{ pathname: "/cars", query: { category: c.category } }}
              className="group bg-surface rounded-card hover:border-foreground flex h-full flex-col gap-3 border border-transparent p-4 transition motion-safe:hover:-translate-y-0.5 md:p-5"
            >
              <LineIcon
                name={c.category}
                className="text-accent size-12 transition-transform duration-300 motion-safe:group-hover:translate-x-1 md:size-14"
              />
              <span className="font-semibold">{tc(`category.${c.category}`)}</span>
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

/** Last screen before the footer: one invitation, on the dark band, the orange kept for the button. */
function ClosingCall() {
  const t = useTranslations("Home.closing");
  const em = (chunks: ReactNode) => <em>{chunks}</em>;
  return (
    <section className="bg-inverse text-inverse-foreground mx-[calc(50%-50vw)] -mb-8">
      <div className="wrap flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between md:py-16">
        <div className="space-y-2">
          <h2 className="text-[clamp(1.75rem,1.3rem+1.8vw,2.75rem)] leading-tight">
            {t.rich("title", { em })}
          </h2>
          <p className="text-inverse-muted max-w-[44ch] md:text-lg">{t("text")}</p>
        </div>
        <Link
          href="/cars"
          className="bg-primary text-primary-foreground rounded-control shadow-card hover:shadow-raised inline-flex min-h-12 shrink-0 items-center gap-2 px-6 text-sm font-semibold transition motion-safe:hover:-translate-y-px"
        >
          {t("button")}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}
