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
      {/* The back office and the customer area are in the profile menu (owner: no duplicates in
          the header); phones also have the tab bar. */}
      {isDeveloper(session.user) && (
        <Link href="/developer" className={NAV_LINK}>
          {/* Phones: a short label, the header must not run off the screen. */}
          <span className="max-sm:hidden">{t("dev")}</span>
          <span className="sm:hidden">{t("devShort")}</span>
        </Link>
      )}
      {/* Phones, customers: the "My account" tab leads to the same place (owner: two things doing
          the same on one screen); the account area has its own tabs and the sign-out. Staff keep
          it for the back office. */}
      <div className={staff ? "contents" : "contents max-md:hidden"}>
        <NextIntlClientProvider messages={{ Nav, StaffAlerts }}>
          <ProfileMenu
            name={session.user.name}
            email={session.user.email}
            staff={staff}
            pushKey={pushKey}
          />
        </NextIntlClientProvider>
      </div>
    </>
  );
}
