import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { AccountBookingRow } from "@/components/account-booking-row";
import { AccountNextBooking } from "@/components/account-next-booking";
import { AccountPageHead } from "@/components/account-page-head";
import { AgencyContact, AgencyContactLive, agencyHours } from "@/components/agency-contact";
import { LineIcon } from "@/components/line-icon";
import { Loading } from "@/components/loading";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SignOutButton } from "@/components/sign-out-button";
import { StaffToConsole } from "@/components/staff-to-console";
import { StarInput } from "@/components/star-input";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { ACTION_LINK, BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { AGENCY } from "@/lib/agency";
import { phaseOf } from "@/lib/booking-status";
import { isExtendable } from "@/lib/extension";
import { endOrOpen } from "@/lib/open-end";
import { isRateable } from "@/lib/rating";
import { requireUser } from "@/server/auth";
import { listUserBookings } from "@/server/bookings";
import { getCancellationState } from "@/server/cancellation-requests";
import { contractsToSign, getCustomerContract } from "@/server/contracts";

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

const PHONE_ROW =
  "flex min-h-14 w-full cursor-pointer items-center gap-3.5 border-b text-left font-medium";

async function Dashboard() {
  const { user } = await requireUser();
  const [t, tn, ts, ta, bookings] = await Promise.all([
    getTranslations("Account"),
    getTranslations("Nav"),
    getTranslations("Security"),
    getTranslations("Agency"),
    listUserBookings(user.id),
  ]);
  await connection(); // "now" decides which rental comes next, at request time
  const now = new Date();
  // A car the customer has now (handed over, not back: COMPLETED comes with the return
  // inspection), even past its return date; else the soonest rental to come (newest first).
  // Leaving today comes first (the customer is on the way), then a car they have now.
  const next =
    bookings.find((b) => phaseOf(b, now) === "pickupToday") ??
    bookings.find((b) => b.status === "CONFIRMED" && b._count.inspections > 0) ??
    bookings.findLast(
      (b) => endOrOpen(b.endAt) >= now && (b.status === "PENDING" || b.status === "CONFIRMED"),
    );

  // The others: what is under way or to come first, the soonest first, then the past ones.
  const live = (b: (typeof bookings)[number]) =>
    phaseOf(b, now) === "overdue" ||
    (endOrOpen(b.endAt) >= now && (b.status === "PENDING" || b.status === "CONFIRMED"));
  const rest = bookings.filter((b) => b !== next);
  const others = [
    ...rest.filter(live).sort((a, b) => a.startAt.getTime() - b.startAt.getTime()),
    ...rest.filter((b) => !live(b)),
  ];

  const [toSign, contract, cancellation] = await Promise.all([
    // Contracts still to sign, shown on their booking: signing is easy to miss otherwise.
    contractsToSign(
      user.id,
      [next, ...others.filter(live)].flatMap((b) => (b ? [b.id] : [])),
    ),
    next ? getCustomerContract(user.id, next.id) : null,
    next ? getCancellationState(user.id, next.id, now) : null,
  ]);
  const before = next && ["pending", "upcoming", "pickupToday"].includes(phaseOf(next, now));

  return (
    <div className="space-y-8 md:space-y-10">
      <AccountPageHead
        title={t("welcome", { name: user.name.split(" ")[0] || user.name })}
        back={null}
        action={
          <>
            {/* The site header, hidden here on a phone, has them otherwise. */}
            <Suspense fallback={null}>
              <LocaleSwitcher />
            </Suspense>
            <ThemeSwitcher />
          </>
        }
      />
      {/* Right after sign-up the confirmation email is on its way: say so, and where to resend. */}
      {!user.emailVerified && (
        <p
          role="status"
          className="border-accent rounded-card border-2 p-4 text-[0.9375rem] max-md:mt-6"
        >
          {t("confirmEmailNotice", { email: user.email })}{" "}
          <Link href="/account/profile" className={ACTION_LINK}>
            {t("confirmEmailLink")}
          </Link>
        </p>
      )}

      {next ? (
        <AccountNextBooking
          booking={next}
          now={now}
          toSign={toSign.has(next.id)}
          hasContract={!!contract?.contract}
          // Same conditions as the booking page (canAskExtension), which decides.
          canExtend={
            !next.billedToPartner &&
            next.endAt !== null &&
            now < next.endAt &&
            isExtendable({
              status: next.status,
              returned: next.inspections.some((i) => i.kind === "RETURN"),
            })
          }
          canCancel={!!cancellation?.canRequest}
        />
      ) : (
        <div className="rounded-panel bg-surface flex flex-col items-start gap-5 p-6 sm:p-10">
          <p className="text-lg">{t(bookings.length > 0 ? "noUpcoming" : "noBookings")}</p>
          <Link href="/cars" className={BUTTON_PRIMARY}>
            {t("browseCars")}
          </Link>
        </div>
      )}

      {/* The day of departure: where to go, what to bring. */}
      <div className={`grid gap-6 ${before ? "md:grid-cols-2" : ""}`}>
        {AGENCY.address && (
          <section
            aria-labelledby="agency"
            className="bg-inverse text-inverse-foreground rounded-panel p-5 sm:p-8"
          >
            <h2 id="agency" className="font-display text-[1.75rem] sm:text-4xl">
              {t(before ? "agencyMeeting" : "agencyTitle")}
            </h2>
            <address className="mt-3 font-semibold whitespace-pre-line not-italic">
              {AGENCY.address}
            </address>
            <p className="mt-0.5 mb-5">{agencyHours(ta)}</p>
            <Suspense fallback={<AgencyContact phone={null} shortCall />}>
              <AgencyContactLive shortCall />
            </Suspense>
          </section>
        )}
        {before && (
          <section
            aria-labelledby="bring"
            className="md:rounded-panel max-md:px-1 md:border md:p-8"
          >
            <h2 id="bring" className="font-display text-[1.75rem] sm:text-4xl">
              {t("bring.title")}
            </h2>
            <ul className="mt-4 space-y-3">
              {(
                [
                  ["idCard", "license"],
                  ["user", "identity"],
                  ["card", "card"],
                ] as const
              ).map(([icon, key]) => (
                <li key={key} className="flex items-start gap-3">
                  <LineIcon name={icon} className="text-link size-5.5" />
                  {t(`bring.${key}`)}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {others.length > 0 && (
        <section aria-labelledby="others" className="md:pt-4">
          <h2 id="others" className="font-display text-[1.75rem] sm:text-[2.5rem]">
            {t("others")}
          </h2>
          <ul className="mt-4 max-md:space-y-2.5 md:divide-y md:border-y">
            {others.map((b) => (
              <li key={b.id}>
                <AccountBookingRow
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
        </section>
      )}

      {/* Phones: the other pages of the account (tabs from md, account/layout.tsx). */}
      <nav aria-label={t("title")} className="border-t md:hidden">
        {(
          [
            ["document", "/account/documents", t("documents")],
            ["user", "/account/profile", t("profile")],
            ["shield", "/account/security", ts("navLabel")],
          ] as const
        ).map(([icon, href, label]) => (
          <Link key={href} href={href} className={PHONE_ROW}>
            <LineIcon name={icon} />
            <span className="flex-1">{label}</span>
            <LineIcon name="chevronRight" className="text-muted size-5" />
          </Link>
        ))}
        <SignOutButton label={tn("signOut")} className={PHONE_ROW} icon />
      </nav>
    </div>
  );
}
