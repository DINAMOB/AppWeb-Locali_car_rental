import { connection } from "next/server";

import { StaffToConsole } from "@/components/staff-to-console";
import { getFormatter, getTranslations } from "next-intl/server";
import { endOrOpen } from "@/lib/open-end";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { SignOutButton } from "@/components/sign-out-button";
import { AccountBookingCard } from "@/components/account-booking-card";
import { AccountPageHead } from "@/components/account-page-head";
import { phaseOf } from "@/lib/booking-status";
import { ACTION_LINK, BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { requireUser } from "@/server/auth";
import { listUserBookings } from "@/server/bookings";
import { contractsToSign } from "@/server/contracts";

export async function generateMetadata() {
  const t = await getTranslations("Account");
  return { title: t("title") };
}

export default function AccountPage() {
  return (
    <>
      {/* A team member is sent to the back office (two separate environments). */}
      <StaffToConsole />
      <Suspense fallback={<Loading />}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  const { user } = await requireUser();
  const [t, tn, format, bookings] = await Promise.all([
    getTranslations("Account"),
    getTranslations("Nav"),
    getFormatter(),
    listUserBookings(user.id),
  ]);
  await connection(); // "now" decides which rental comes next, at request time
  const now = new Date();
  const tc = await getTranslations("Common");
  // A car the customer has now (handed over, not back: COMPLETED comes with the return
  // inspection), even past its return date; else the soonest rental to come (newest first).
  // Leaving today comes first (the customer is on the way), then a car they have now.
  const leavingToday = bookings.find((b) => phaseOf(b, now) === "pickupToday");
  const ongoing = leavingToday
    ? undefined
    : bookings.find((b) => b.status === "CONFIRMED" && b._count.inspections > 0);
  const next =
    leavingToday ??
    ongoing ??
    bookings.findLast(
      (b) => endOrOpen(b.endAt) >= now && (b.status === "PENDING" || b.status === "CONFIRMED"),
    );
  const overdue = !!ongoing && ongoing.endAt !== null && ongoing.endAt < now;

  const nextToSign = next ? (await contractsToSign(user.id, [next.id])).has(next.id) : false;

  return (
    <div className="space-y-10">
      <AccountPageHead title={t("welcome", { name: user.name })} />
      {/* Right after sign-up the confirmation email is on its way: say so, and where to resend. */}
      {!user.emailVerified && (
        <p role="status" className="bg-surface border-accent rounded-card border-l-4 p-4 text-sm">
          {t("confirmEmailNotice", { email: user.email })}{" "}
          <Link href="/account/profile" className={ACTION_LINK}>
            {t("confirmEmailLink")}
          </Link>
        </p>
      )}

      <section aria-labelledby="next-booking" className="space-y-4">
        <h2 id="next-booking" className={SECTION_TITLE}>
          {t(leavingToday ? "todayBooking" : ongoing ? "currentBooking" : "nextBooking")}
        </h2>
        {next ? (
          // The same card as in "My bookings"; a car out says when it is due back.
          <div className="max-w-2xl">
            <AccountBookingCard
              booking={next}
              now={now}
              toSign={nextToSign}
              note={
                ongoing ? (
                  <span
                    className={overdue ? "text-danger" : undefined}
                    role={overdue ? "alert" : undefined}
                  >
                    {t(overdue ? "returnOverdue" : "returnDue", {
                      date: formatDateTime(format, next.endAt ?? tc("openEnd")),
                    })}
                  </span>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="rounded-panel bg-surface flex flex-col items-start gap-5 p-6 sm:p-8">
            <p className="text-lg">{t("noBookings")}</p>
            <Link href="/cars" className={BUTTON_PRIMARY}>
              {t("browseCars")}
            </Link>
          </div>
        )}
      </section>
      {/* The header hides this button on phones. */}
      <div className="sm:hidden">
        <SignOutButton
          label={tn("signOut")}
          className={`${BUTTON_SECONDARY} w-full justify-center`}
        />
      </div>
    </div>
  );
}
