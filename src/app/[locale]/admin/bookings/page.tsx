import { connection } from "next/server";
import { PhaseBadge } from "@/components/status-badge";
import { phaseOf, sortForDesk } from "@/lib/booking-status";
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
        <Link href="/admin/bookings/new" className={BUTTON_PRIMARY} data-tour="new-booking">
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
  const [t, ta, tf, format, bookings] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Account"),
    getTranslations("FleetCare"),
    getFormatter(),
    listAllBookings(filter).then((list) => sortForDesk(list, now)),
  ]);
  const tp = await getTranslations("BookingPhase");
  const openEnd = (await getTranslations("Common"))("openEnd");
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
      <FilterForm resetHref="/admin/bookings" filtered={isFiltered(filter)}>
        <SearchField value={filter.q} placeholder={t("filters.placeholders.bookings")} />
        <SelectField
          name="status"
          label={t("columns.status")}
          value={filter.status}
          options={BOOKING_STATUSES.map((s) => ({ value: s, label: ta(`status.${s}`) }))}
        />
        <DayRangeFields {...dayValues(query)} />
      </FilterForm>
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
                  return <PhaseBadge key="status" phase={phase} label={tp(phase)} />;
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
