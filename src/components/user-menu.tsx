import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession, staffRouteAllowed } from "@/server/auth";
import { vapidPublicKey } from "@/server/staff-alerts";
import { isAdmin, isDeveloper } from "@/server/roles";
import { ProfileMenu } from "./profile-menu";
import { BUTTON_PRIMARY_SMALL, NAV_LINK } from "./ui";

/**
 * Right of the header. Signed in: the rentals ("My bookings"), the back office for staff, and
 * the profile menu, which holds everything about the person (profile, security, documents).
 */
export async function UserMenu() {
  const [t, session] = await Promise.all([getTranslations("Nav"), getSession()]);

  if (!session) {
    return (
      <>
        <Link href="/sign-in" className={NAV_LINK}>
          {t("signIn")}
        </Link>
        {/* Phones: no room in the header; the sign-in page links to sign-up. */}
        <Link href="/sign-up" className={`${BUTTON_PRIMARY_SMALL} max-sm:hidden`}>
          {t("signUp")}
        </Link>
      </>
    );
  }

  const staff = isAdmin(session.user);
  // Booking alerts (D39) in the profile menu: staff who take bookings, when the server has the keys.
  const publicKey = vapidPublicKey();
  const pushKey =
    staff && publicKey && (await staffRouteAllowed(session, ["BOOKINGS"])) ? publicKey : null;
  const { Nav, StaffAlerts } = await getMessages();
  return (
    <>
      {/* Phones: the tab bar has "My account" and the profile menu has the back office. */}
      {staff && (
        <Link href="/admin" className={`${NAV_LINK} max-sm:hidden`}>
          {t("admin")}
        </Link>
      )}
      {isDeveloper(session.user) && (
        <Link href="/developer" className={NAV_LINK}>
          {/* Phones: a short label, the header must not run off the screen. */}
          <span className="max-sm:hidden">{t("dev")}</span>
          <span className="sm:hidden">{t("devShort")}</span>
        </Link>
      )}
      {/* The way in to the customer area (current rental, bookings, details): always named. */}
      {!isDeveloper(session.user) && (
        <Link href="/account" className={`${NAV_LINK} max-sm:hidden`}>
          {t("account")}
        </Link>
      )}
      <NextIntlClientProvider messages={{ Nav, StaffAlerts }}>
        <ProfileMenu
          name={session.user.name}
          email={session.user.email}
          staff={staff}
          pushKey={pushKey}
        />
      </NextIntlClientProvider>
    </>
  );
}
