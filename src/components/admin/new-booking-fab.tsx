import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession, staffRouteAllowed } from "@/server/auth";

/**
 * "+" always at hand for staff who take bookings (owner request): on every page, the public
 * site included, above the phone tab bar. Same rule as the back office (two-factor in
 * production, BOOKINGS right); the booking page checks it again. Reads the session: callers
 * wrap it in <Suspense>.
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
      className="bg-primary text-primary-foreground shadow-raised fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 grid size-14 place-items-center rounded-full text-3xl leading-none font-semibold transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 md:right-8 md:bottom-8 print:hidden"
    >
      <span aria-hidden="true">+</span>
    </Link>
  );
}
