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
import { BUTTON_PRIMARY } from "@/components/ui";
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
import { DATE_TIME_FORMAT } from "@/lib/date-format";

export default async function AdminBookingsPage({
  searchParams,
}: PageProps<"/[locale]/admin/bookings">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("bookings")}</h1>
        <Link href="/admin/bookings/new" className={BUTTON_PRIMARY}>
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
  await requireAdmin();
  const query: Query = await searchParams;
  const filter = parseBookingFilter(query);
  const [t, ta, tf, format, bookings] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Account"),
    getTranslations("FleetCare"),
    getFormatter(),
    listAllBookings(filter),
  ]);
  const range = (start: Date, end: Date) => format.dateTimeRange(start, end, DATE_TIME_FORMAT);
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
        <p>{t("filters.empty")}</p>
      ) : (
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
              className="text-link font-mono underline"
            >
              {b.reference}
            </Link>,
            `${b.vehicle.brand} ${b.vehicle.model} · ${b.vehicle.plate}`,
            b.user.name,
            range(b.startAt, b.endAt),
            ta(`status.${b.status}`),
            formatCents(format, b.totalCents),
            b.inspections.map((i) => tf(`kind.${i.kind}`)).join(" · ") || "—",
          ])}
        />
      )}
    </div>
  );
}
