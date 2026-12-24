import { connection } from "next/server";
import { PhaseBadge } from "@/components/status-badge";
import {
  BOOKING_GROUPS,
  inBookingGroup,
  phaseOf,
  sortForDesk,
  type BookingGroup,
} from "@/lib/booking-status";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import {
  DayRangeFields,
  FilterForm,
  ResultCount,
  SearchField,
  SelectField,
} from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { Link } from "@/i18n/navigation";
import { BUTTON_PRIMARY, PAGE_TITLE } from "@/components/ui";
import { BOTTOM_DOCK } from "@/components/tab-links";
import {
  BOOKING_STATUSES,
  dayValues,
  isFiltered,
  parseBookingFilter,
  type Query,
} from "@/lib/admin-filters";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { BOOKING_LIST_LIMIT, listAllBookings } from "@/server/bookings";
import { formatDateTime, formatDateTimeRange } from "@/lib/date-format";
import { AlertPill } from "@/components/admin/alert-pill";
import { bookingGaps } from "@/lib/missing-info";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("bookings") };
}

export default async function AdminBookingsPage({
  searchParams,
}: PageProps<"/[locale]/admin/bookings">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={PAGE_TITLE}>{t("bookings")}</h1>
        {/* Phones: the "+" of the bottom bar does it. */}
        <Link
          href="/admin/bookings/new"
          className={`${BUTTON_PRIMARY} max-md:hidden`}
          data-tour="new-booking"
        >
          {t("newBooking")}
        </Link>
      </div>
      <Suspense fallback={<Loading />}>
        <BookingTable searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function BookingTable({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/bookings">["searchParams"];
}) {
  await requireAdmin("BOOKINGS");
  const query: Query = await searchParams;
  await connection(); // "now": what is going on with each booking (to come, out, late…)
  const now = new Date();
  const filter = parseBookingFilter(query);
  const [t, ta, tf, format, all] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Account"),
    getTranslations("FleetCare"),
    getFormatter(),
    listAllBookings(filter).then((list) => sortForDesk(list, now)),
  ]);
  // Quick filter by what is going on (owner request: like the vehicles), counts on each.
  const group: BookingGroup = BOOKING_GROUPS.find((g) => g === query.group) ?? "all";
  const phased = all.map((b) => ({ b, phase: phaseOf(b, now) }));
  const counts = Object.fromEntries(
    BOOKING_GROUPS.map((g) => [g, phased.filter((x) => inBookingGroup(g, x.phase)).length]),
  ) as Record<BookingGroup, number>;
  const bookings = phased.filter((x) => inBookingGroup(group, x.phase)).map((x) => x.b);
  const groupHref = (g: BookingGroup) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (k !== "group" && typeof v === "string" && v) params.set(k, v);
    }
    if (g !== "all") params.set("group", g);
    const qs = params.toString();
    return `/admin/bookings${qs ? `?${qs}` : ""}`;
  };
  const tp = await getTranslations("BookingPhase");
  const openEnd = (await getTranslations("Common"))("openEnd");
  // Customer details missing on a booking to come or under way: a pill, the list in its tip.
  // On a phone the card is a link: the list is said in the pill, no focusable tip inside it.
  const toComplete = (b: (typeof bookings)[number], tip: boolean) => {
    const gaps = bookingGaps(b);
    if (gaps.length === 0) return null;
    const full = t("missingInfo.label", {
      items: format.list(gaps.map((g) => t(`missingInfo.booking.${g}`))),
    });
    return tip ? (
      <AlertPill tone="soon" hint={full}>
        {t("missingInfo.short")}
      </AlertPill>
    ) : (
      <span className="text-warning block text-sm">{full}</span>
    );
  };
  // Start and end on their own lines: a range wraps unevenly in a narrow column.
  const range = (start: Date, end: Date | null) => (
    <>
      <span className="block whitespace-nowrap">{formatDateTime(format, start)}</span>
      <span className="text-muted block whitespace-nowrap">
        {formatDateTime(format, end ?? openEnd)}
      </span>
    </>
  );
  return (
    <div className="space-y-4">
      <FilterForm
        resetHref="/admin/bookings"
        filtered={isFiltered(filter)}
        search={<SearchField value={filter.q} placeholder={t("filters.placeholders.bookings")} />}
      >
        <SelectField
          name="status"
          label={t("columns.status")}
          value={filter.status}
          options={BOOKING_STATUSES.map((s) => ({ value: s, label: ta(`status.${s}`) }))}
        />
        <DayRangeFields {...dayValues(query)} />
        {group !== "all" && <input type="hidden" name="group" value={group} />}
      </FilterForm>
      {/* Quick filters by what is going on: one click, the count on each (as for the vehicles). */}
      <nav
        aria-label={t("bookingGroups.label")}
        // Phones: docked at the bottom like the tabs of the other pages (owner request 2026-12-11).
        className={`-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 ${BOTTOM_DOCK}`}
      >
        <div className="bg-background md:shadow-card md:rounded-card inline-flex min-w-max gap-1 md:border md:p-1">
          {BOOKING_GROUPS.map((g) => {
            const active = group === g;
            return (
              <Link
                key={g}
                href={groupHref(g)}
                aria-current={active ? "page" : undefined}
                className={`rounded-control inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium transition-colors ${
                  active
                    ? "bg-selected text-selected-foreground font-semibold max-md:border max-md:border-transparent"
                    : "text-muted hover:bg-surface hover:text-foreground max-md:border-field max-md:text-foreground max-md:border"
                } ${g === "toHandle" && counts.toHandle > 0 && !active ? "text-danger" : ""}`}
              >
                <span>{t(`bookingGroups.${g}`)}</span>
                <span
                  className={`rounded-full px-2 text-xs tabular-nums ${active ? "bg-primary text-primary-foreground" : "bg-surface"}`}
                >
                  {counts[g]}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
      <ResultCount count={bookings.length} capped={BOOKING_LIST_LIMIT} />
      {bookings.length === 0 ? (
        <p className="bg-background rounded-card shadow-card text-muted border p-4 sm:p-5">
          {t("filters.empty")}
        </p>
      ) : (
        <div data-tour="booking-list">
          {/* Phones: one card per booking, everything readable without scrolling sideways. */}
          <ul className="bg-background rounded-card shadow-card divide-y overflow-hidden border md:hidden">
            {bookings.map((b) => {
              const phase = phaseOf(b, now);
              return (
                <li key={b.id}>
                  <Link
                    href={`/admin/bookings/${b.id}`}
                    className="hover:bg-surface block space-y-1 p-4 transition-colors"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-link font-mono text-sm underline">{b.reference}</span>
                      <PhaseBadge phase={phase} label={tp(phase)} />
                    </span>
                    <span className="block font-medium">{b.user.name}</span>
                    {toComplete(b, false)}
                    <span className="text-muted block text-sm">
                      {b.vehicle.brand} {b.vehicle.model} · {b.vehicle.plate}
                    </span>
                    <span className="flex items-baseline justify-between gap-2 text-sm">
                      <span>{formatDateTimeRange(format, b.startAt, b.endAt ?? openEnd)}</span>
                      <span className="font-semibold tabular-nums">
                        {formatCents(format, b.totalCents)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="bg-background rounded-card shadow-card border px-4 py-2 max-md:hidden">
            <DataTable
              rowLink
              label={t("bookings")}
              headers={[
                t("columns.reference"),
                { label: t("columns.vehicle"), hideBelow: "md" },
                t("columns.customer"),
                t("columns.period"),
                t("columns.status"),
                { label: t("columns.total"), numeric: true },
                { label: t("columns.inspections"), hideBelow: "md" },
              ]}
              rows={bookings.map((b) => [
                <Link
                  key="ref"
                  href={`/admin/bookings/${b.id}`}
                  className="text-link font-mono whitespace-nowrap underline"
                >
                  {b.reference}
                </Link>,
                `${b.vehicle.brand} ${b.vehicle.model} · ${b.vehicle.plate}`,
                b.user.name,
                range(b.startAt, b.endAt),
                (() => {
                  const phase = phaseOf(b, now);
                  return (
                    <span key="status" className="flex flex-wrap items-center gap-1.5">
                      <PhaseBadge phase={phase} label={tp(phase)} />
                      {toComplete(b, true)}
                    </span>
                  );
                })(),
                formatCents(format, b.totalCents),
                b.inspections.map((i) => tf(`kind.${i.kind}`)).join(" · ") || "—",
              ])}
            />
          </div>
        </div>
      )}
    </div>
  );
}
