import { connection } from "next/server";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { getFormatter, getTranslations } from "next-intl/server";
import { endOrOpen } from "@/lib/open-end";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { SignOutButton } from "@/components/sign-out-button";
import { PhaseBadge } from "@/components/status-badge";
import { phaseOf } from "@/lib/booking-status";
import { ACTION_LINK, BUTTON_PRIMARY, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { Link } from "@/i18n/navigation";
import { formatDateTime, formatDateTimeRange } from "@/lib/date-format";
import { requireUser } from "@/server/auth";
import { listUserBookings } from "@/server/bookings";
import { contractsToSign } from "@/server/contracts";

export async function generateMetadata() {
  const t = await getTranslations("Account");
  return { title: t("title") };
}

export default function AccountPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { user } = await requireUser();
  const [t, tn, ts, format, bookings] = await Promise.all([
    getTranslations("Account"),
    getTranslations("Nav"),
    getTranslations("Security"),
    getFormatter(),
    listUserBookings(user.id),
  ]);
  await connection(); // "now" decides which rental comes next, at request time
  const now = new Date();
  const [tp, tc] = await Promise.all([getTranslations("BookingPhase"), getTranslations("Common")]);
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

  const shortcuts: { href: string; label: string; icon: LineIconName }[] = [
    { href: "/account/bookings", label: t("bookings"), icon: "calendar" },
    { href: "/account/documents", label: t("documents"), icon: "document" },
    { href: "/account/profile", label: t("profile"), icon: "user" },
    { href: "/account/security", label: ts("navLabel"), icon: "lock" },
  ];

  return (
    <div className="space-y-10">
      <h1 className={PAGE_TITLE}>{t("welcome", { name: user.name })}</h1>
      {/* Right after sign-up the confirmation email is on its way: say so, and where to resend. */}
      {!user.emailVerified && (
        <p role="status" className="bg-surface border-accent rounded-card border-l-4 p-4 text-sm">
          {t("confirmEmailNotice", { email: user.email })}{" "}
          <Link href="/account/profile" className="text-link underline">
            {t("confirmEmailLink")}
          </Link>
        </p>
      )}

      <section aria-labelledby="next-booking" className="space-y-4">
        <h2 id="next-booking" className={SECTION_TITLE}>
          {t(leavingToday ? "todayBooking" : ongoing ? "currentBooking" : "nextBooking")}
        </h2>
        {next ? (
          // The showroom card: the car on the mist floor, then what is next and the one action.
          <div className="rounded-panel bg-surface grid gap-6 p-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-center sm:p-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <VehicleImage
              src={next.vehicle.imageUrl}
              sizes="(min-width: 1024px) 320px, (min-width: 640px) 240px, 100vw"
            />
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-display text-3xl sm:text-4xl">
                  {next.vehicle.brand} {next.vehicle.model}
                </p>
                <PhaseBadge phase={phaseOf(next, now)} label={tp(phaseOf(next, now))} />
              </div>
              {ongoing ? (
                <p
                  className={`font-medium ${overdue ? "text-danger" : ""}`}
                  role={overdue ? "alert" : undefined}
                >
                  {t(overdue ? "returnOverdue" : "returnDue", {
                    date: formatDateTime(format, next.endAt ?? tc("openEnd")),
                  })}
                </p>
              ) : (
                <p className="font-medium">
                  {formatDateTimeRange(format, next.startAt, next.endAt ?? tc("openEnd"))}
                </p>
              )}
              <p className="text-muted font-mono text-xs tracking-widest">{next.reference}</p>
              {/* The next step stands out: signing when the contract waits, else the booking. */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-2">
                {nextToSign ? (
                  <>
                    <Link href={`/account/bookings/${next.id}/contract`} className={BUTTON_PRIMARY}>
                      {t("signContract")}
                    </Link>
                    <Link href={`/account/bookings/${next.id}`} className={ACTION_LINK}>
                      {t("bookingLink")}
                    </Link>
                  </>
                ) : (
                  <Link href={`/account/bookings/${next.id}`} className={BUTTON_PRIMARY}>
                    {t("bookingLink")}
                  </Link>
                )}
              </div>
            </div>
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

      <nav aria-label={t("shortcutsLabel")}>
        <ul className="grid gap-3 sm:grid-cols-2">
          {shortcuts.map((s) => (
            <li key={s.href}>
              <Link
                href={s.href}
                className="rounded-card bg-surface hover:shadow-raised group flex min-h-16 items-center justify-between gap-3 px-4 font-semibold transition-shadow"
              >
                <span className="flex items-center gap-3">
                  <span className="bg-background text-link grid size-10 shrink-0 place-items-center rounded-full">
                    <LineIcon name={s.icon} className="size-5" />
                  </span>
                  {s.label}
                </span>
                <span
                  aria-hidden="true"
                  className="bg-primary text-primary-foreground grid size-8 shrink-0 place-items-center rounded-full transition-transform motion-safe:group-hover:translate-x-0.5"
                >
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* The header hides this button on phones. */}
      <div className="sm:hidden">
        <SignOutButton label={tn("signOut")} />
      </div>
    </div>
  );
}
