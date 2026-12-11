import { getTranslations } from "next-intl/server";
import { endOrOpen } from "@/lib/open-end";
import { connection } from "next/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { AccountBookingCard } from "@/components/account-booking-card";
import { AccountPageHead } from "@/components/account-page-head";
import { phaseOf } from "@/lib/booking-status";
import { BUTTON_PRIMARY, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { StarInput } from "@/components/star-input";
import { isRateable } from "@/lib/rating";

import { requireUser } from "@/server/auth";
import { listUserBookings } from "@/server/bookings";
import { contractsToSign } from "@/server/contracts";

export async function generateMetadata() {
  const t = await getTranslations("Account");
  return { title: t("bookings") };
}

export default async function AccountBookingsPage() {
  const t = await getTranslations("Account");
  return (
    <section className="space-y-6">
      <AccountPageHead title={t("bookings")} />
      <Suspense fallback={<Loading />}>
        <BookingList />
      </Suspense>
    </section>
  );
}

async function BookingList() {
  const { user } = await requireUser();
  const [t, bookings] = await Promise.all([getTranslations("Account"), listUserBookings(user.id)]);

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
    <ul className="grid gap-3 sm:gap-4 xl:grid-cols-2">
      {items.map((b) => (
        <li key={b.id}>
          <AccountBookingCard
            booking={b}
            now={now}
            toSign={toSign.has(b.id)}
            footer={
              isRateable(b, now) ? (
                <StarInput bookingId={b.id} current={b.rating?.stars ?? null} />
              ) : undefined
            }
          />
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
