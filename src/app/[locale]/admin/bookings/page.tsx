import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { listAllBookings } from "@/server/bookings";
import { DATE_TIME_FORMAT } from "@/lib/date-format";

export default async function AdminBookingsPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("bookings")}</h1>
      <Suspense fallback={<Loading />}>
        <BookingTable />
      </Suspense>
    </section>
  );
}

async function BookingTable() {
  await requireAdmin();
  const [t, ta, tf, format, bookings] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Account"),
    getTranslations("FleetCare"),
    getFormatter(),
    listAllBookings(),
  ]);
  const range = (start: Date, end: Date) => format.dateTimeRange(start, end, DATE_TIME_FORMAT);
  return (
    <DataTable
      headers={[
        t("columns.reference"),
        t("columns.vehicle"),
        t("columns.customer"),
        t("columns.period"),
        t("columns.status"),
        t("columns.total"),
        t("columns.inspections"),
      ]}
      rows={bookings.map((b) => [
        <Link key="ref" href={`/admin/bookings/${b.id}`} className="text-link font-mono underline">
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
  );
}
