import { getFormatter, getTranslations } from "next-intl/server";
import { endOrOpen } from "@/lib/open-end";
import { connection } from "next/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { PhaseBadge } from "@/components/status-badge";
import { phaseOf } from "@/lib/booking-status";
import { ACTION_LINK, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { Link } from "@/i18n/navigation";
import { StarInput } from "@/components/star-input";
import { isRateable } from "@/lib/rating";
import { formatCents } from "@/lib/money";
import { requireUser } from "@/server/auth";
import { listUserBookings } from "@/server/bookings";
import { contractsToSign } from "@/server/contracts";
import { formatDateTime } from "@/lib/date-format";

export async function generateMetadata() {
  const t = await getTranslations("Account");
  return { title: t("bookings") };
}

export default async function AccountBookingsPage() {
  const t = await getTranslations("Account");
  return (
    <section className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("bookings")}</h1>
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
  const [tp, tc] = await Promise.all([getTranslations("BookingPhase"), getTranslations("Common")]);

  const date = (d: Date) => formatDateTime(format, d);
  // Upcoming: still to happen or under way, and not cancelled. The rest is history.
  // Under way first (out, late, leaving today), then the soonest pick-up.
  const rank = (b: (typeof bookings)[number]) => {
    const phase = phaseOf(b, now);
    return phase === "overdue" || phase === "ongoing" || phase === "returnToday"
      ? 0
      : phase === "pickupToday"
        ? 1
        : 2;
  };
  const upcoming = bookings
    .filter(
      (b) =>
        (endOrOpen(b.endAt) >= now && (b.status === "PENDING" || b.status === "CONFIRMED")) ||
        phaseOf(b, now) === "overdue",
    )
    .sort((a, b) => rank(a) - rank(b) || a.startAt.getTime() - b.startAt.getTime());
  const past = bookings.filter((b) => !upcoming.includes(b));
  // Contracts still to sign, shown on their booking: signing is easy to miss otherwise.
  const toSign = await contractsToSign(
    user.id,
    upcoming.map((b) => b.id),
  );

  const list = (items: typeof bookings) => (
    <ul className="space-y-3">
      {items.map((b) => (
        <li key={b.id} className="rounded-card border p-4">
          <div className="flex gap-4">
            <div className="w-24 shrink-0 max-sm:hidden">
              <VehicleImage src={b.vehicle.imageUrl} sizes="96px" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-muted font-mono text-xs tracking-widest">
                  {t("reference", { reference: b.reference })}
                </p>
                <PhaseBadge phase={phaseOf(b, now)} label={tp(phaseOf(b, now))} />
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <p className="font-semibold">
                  {b.vehicle.brand} {b.vehicle.model}
                </p>
                <p className="font-semibold tabular-nums">{formatCents(format, b.totalCents)}</p>
              </div>
              <p className="text-sm">
                {t("period", {
                  start: date(b.startAt),
                  end: b.endAt ? date(b.endAt) : tc("openEnd"),
                })}
              </p>
              {/* Every booking has its page (details, condition reports once recorded). */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
                {toSign.has(b.id) && (
                  <Link
                    href={`/account/bookings/${b.id}/contract`}
                    className="border-accent bg-surface rounded-control inline-flex min-h-10 items-center gap-2 border border-dashed px-3 text-sm font-medium"
                  >
                    <span aria-hidden="true">✍</span>
                    {t("signContract")}
                  </Link>
                )}
                <Link href={`/account/bookings/${b.id}`} className={ACTION_LINK}>
                  {t("bookingLink")}
                </Link>
              </div>
            </div>
          </div>
          {isRateable(b, now) && (
            <div className="mt-3 border-t pt-3">
              <StarInput bookingId={b.id} current={b.rating?.stars ?? null} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-8">
      {(
        [
          ["upcoming", upcoming],
          ["past", past],
        ] as const
      ).map(([key, items]) =>
        items.length === 0 ? null : (
          <section key={key} aria-labelledby={`bookings-${key}`} className="space-y-3">
            <h2 id={`bookings-${key}`} className={SECTION_TITLE}>
              {t(key)}
            </h2>
            {list(items)}
          </section>
        ),
      )}
    </div>
  );
}
