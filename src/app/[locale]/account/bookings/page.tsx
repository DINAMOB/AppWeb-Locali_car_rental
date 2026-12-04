import { getFormatter, getTranslations } from "next-intl/server";
import { endOrOpen } from "@/lib/open-end";
import { connection } from "next/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { PhaseBadge } from "@/components/status-badge";
import { phaseOf } from "@/lib/booking-status";
import { ACTION_LINK, BUTTON_PRIMARY, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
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
    <section className="space-y-6">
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

  if (bookings.length === 0)
    return (
      <div className="rounded-panel bg-surface flex flex-col items-start gap-5 p-6 sm:p-8">
        <p className="text-lg">{t("noBookings")}</p>
        <Link href="/cars" className={BUTTON_PRIMARY}>
          {t("browseCars")}
        </Link>
      </div>
    );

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
    <ul className="grid gap-4 xl:grid-cols-2">
      {items.map((b) => (
        <li key={b.id} className="rounded-card bg-surface flex flex-col p-4 sm:p-5">
          <div className="flex gap-4 sm:gap-5">
            <div className="w-24 shrink-0 sm:w-36">
              <VehicleImage src={b.vehicle.imageUrl} sizes="(min-width: 640px) 144px, 96px" />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-muted font-mono text-xs tracking-widest">
                  {t("reference", { reference: b.reference })}
                </p>
                <PhaseBadge phase={phaseOf(b, now)} label={tp(phaseOf(b, now))} />
              </div>
              <p className="font-display text-2xl sm:text-3xl">
                {b.vehicle.brand} {b.vehicle.model}
              </p>
              <p className="text-sm">
                {t("period", {
                  start: date(b.startAt),
                  end: b.endAt ? date(b.endAt) : tc("openEnd"),
                })}
              </p>
              <p className="font-display text-2xl tabular-nums">
                {formatCents(format, b.totalCents)}
              </p>
            </div>
          </div>
          {/* Every booking has its page (details, condition reports once recorded). The next
              step leads: signing the contract when it waits. */}
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            {toSign.has(b.id) && (
              <Link href={`/account/bookings/${b.id}/contract`} className={BUTTON_PRIMARY}>
                {t("signContract")}
              </Link>
            )}
            <Link href={`/account/bookings/${b.id}`} className={ACTION_LINK}>
              {t("bookingLink")}
            </Link>
          </div>
          {isRateable(b, now) && (
            <div className="mt-4 border-t pt-4">
              <StarInput bookingId={b.id} current={b.rating?.stars ?? null} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-10">
      {(
        [
          ["upcoming", upcoming],
          ["past", past],
        ] as const
      ).map(([key, items]) =>
        items.length === 0 ? null : (
          <section key={key} aria-labelledby={`bookings-${key}`} className="space-y-4">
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
