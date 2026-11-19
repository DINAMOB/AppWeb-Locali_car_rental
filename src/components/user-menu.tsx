import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession } from "@/server/auth";
import { isAdmin } from "@/server/roles";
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
  return (
    <>
      {/* Phones: the tab bar has "My booking" and the profile menu has the back office. */}
      {staff && (
        <Link href="/admin" className={`${NAV_LINK} max-sm:hidden`}>
          {t("admin")}
        </Link>
      )}
      <Link href="/account/bookings" className={`${NAV_LINK} max-sm:hidden`}>
        {t("bookings")}
      </Link>
      <ProfileMenu name={session.user.name} email={session.user.email} staff={staff} />
    </>
  );
}
