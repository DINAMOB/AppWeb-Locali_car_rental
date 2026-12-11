import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession, staffRouteAllowed } from "@/server/auth";

/**
 * "+" new booking always at hand for staff who take bookings (owner request): in the sticky
 * header, in the back office only (owner request, 2026-12-10: no longer on the public site, where
 * it covered the home page; globals.css hides it outside [data-console]). Same rule as the back office (two-factor in
 * production, BOOKINGS right); the booking page checks it again. Phones: not here, the "+" sits in
 * the middle of the bottom bar (owner request 2026-12-11, admin/console-nav.tsx); from md in the
 * header, from lg with the words. Reads the session: callers wrap it in <Suspense>.
 */
export async function NewBookingFab() {
  const session = await getSession();
  if (!(await staffRouteAllowed(session, ["BOOKINGS"]))) return null;
  const t = await getTranslations("Admin");
  return (
    <Link
      href="/admin/bookings/new"
      aria-label={t("newBooking")}
      title={t("newBooking")}
      data-tour="new-booking-fab"
      data-new-booking
      className="bg-primary text-primary-foreground inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 max-md:hidden lg:w-auto lg:px-4 print:hidden"
    >
      <span aria-hidden="true" className="text-2xl leading-none">
        +
      </span>
      <span aria-hidden="true" className="max-lg:hidden">
        {t("newBooking")}
      </span>
    </Link>
  );
}
