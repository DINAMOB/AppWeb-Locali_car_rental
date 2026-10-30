import { getFormatter, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { ACTION_LINK } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { StarInput } from "@/components/star-input";
import { isRateable } from "@/lib/rating";
import { formatCents } from "@/lib/money";
import { requireUser } from "@/server/auth";
import { listUserBookings } from "@/server/bookings";
import { DATE_TIME_FORMAT } from "@/lib/date-format";

export default async function AccountBookingsPage() {
  const t = await getTranslations("Account");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("bookings")}</h1>
      <Suspense fallback={<Loading />}>
        <BookingList />
      </Suspense>
    </section>
  );
}

async function BookingList() {
  const { user } = await requireUser();
  const [t, format, bookings] = await Promise.all([
    getTranslations("Account"),
    getFormatter(),
    listUserBookings(user.id),
  ]);

  if (bookings.length === 0) return <p>{t("noBookings")}</p>;

  await connection(); // "now" decides which rentals are over, at request time
  const now = new Date();

  const date = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  return (
    <ul className="space-y-3">
      {bookings.map((b) => (
        <li key={b.id} className="rounded border p-4">
          <p className="text-muted font-mono text-xs tracking-widest">
            {t("reference", { reference: b.reference })}
          </p>
          <p className="font-semibold">
            {b.vehicle.brand} {b.vehicle.model}
          </p>
          <p className="text-sm">{t("period", { start: date(b.startAt), end: date(b.endAt) })}</p>
          <p className="text-sm">
            {t(`status.${b.status}`)} · {formatCents(format, b.totalCents)}
          </p>
          {/* Every booking has its page (details, condition reports once recorded). */}
          <p className="mt-2">
            <Link href={`/account/bookings/${b.id}`} className={ACTION_LINK}>
              {t(b._count.inspections > 0 ? "inspectionLink" : "bookingLink")}
            </Link>
          </p>
          {isRateable(b, now) && (
            <div className="mt-3 border-t pt-3">
              <StarInput bookingId={b.id} current={b.rating?.stars ?? null} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
