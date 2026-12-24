import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession } from "@/server/auth";
import { staffPushKey } from "@/server/staff-push";
import { isAdmin, isDeveloper } from "@/server/roles";
import { ProfileMenu } from "./profile-menu";
import { LineIcon } from "./line-icon";
import { NAV_LINK } from "./ui";

/**
 * Right of the header. Signed in: the rentals ("My bookings"), the back office for staff, and
 * the profile menu, which holds everything about the person (profile, security, documents).
 */
export async function UserMenu() {
  const [t, session] = await Promise.all([getTranslations("Nav"), getSession()]);

  if (!session) {
    return (
      // One entry: the sign-in page also leads to sign-up. Phones: the "My account" tab.
      <Link
        href="/account"
        className="rounded-control border-field hover:border-foreground inline-flex min-h-11 items-center gap-2 border px-4 text-[0.9375rem] font-semibold transition-colors max-md:hidden"
      >
        <span className="season-profile">
          <LineIcon name="user" className="size-5" />
        </span>
        {t("account")}
      </Link>
    );
  }

  const staff = isAdmin(session.user);
  // Booking alerts (D39) in the profile menu: staff who take bookings, when the server has the keys.
  const pushKey = await staffPushKey(session);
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
