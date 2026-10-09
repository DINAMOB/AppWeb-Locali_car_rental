import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { formatCents } from "@/lib/money";
import { requireUser } from "@/server/auth";
import { listUserBookings } from "@/server/bookings";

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

  const date = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeStyle: "short" });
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
        </li>
      ))}
    </ul>
  );
}
