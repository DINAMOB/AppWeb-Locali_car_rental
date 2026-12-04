import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession, staffRouteAllowed } from "@/server/auth";

/**
 * "+" new booking always at hand for staff who take bookings (owner request): in the sticky
 * header, on every page, the public site included. It used to float in a corner, where it hid
 * whatever scrolled under it (buttons, figures). Same rule as the back office (two-factor in
 * production, BOOKINGS right); the booking page checks it again. Phones (owner request): a
 * round "+" floating at the bottom, above the tab bar, within thumb reach; from md in the header,
 * from lg with the words. Reads the session: callers wrap it in <Suspense>.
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
      className="bg-primary text-primary-foreground max-md:shadow-raised inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 max-md:fixed max-md:right-4 max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-md:z-40 max-md:size-14 lg:w-auto lg:px-4 print:hidden"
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
