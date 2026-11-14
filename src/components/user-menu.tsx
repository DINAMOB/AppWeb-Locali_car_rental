import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession } from "@/server/auth";
import { isAdmin } from "@/server/roles";
import { SignOutButton } from "./sign-out-button";
import { BUTTON_PRIMARY_SMALL, NAV_LINK } from "./ui";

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

  return (
    <>
      {isAdmin(session.user) && (
        <Link href="/admin" className={NAV_LINK}>
          {t("admin")}
        </Link>
      )}
      {/* Admin on a phone: three links do not fit; the tab bar leads to the account. */}
      <Link
        href="/account"
        className={`${NAV_LINK} ${isAdmin(session.user) ? "max-sm:hidden" : ""}`}
      >
        {t("account")}
      </Link>
      {/* Phones: no room in the header; the account page has the button. */}
      <span className="max-sm:hidden">
        <SignOutButton label={t("signOut")} />
      </span>
    </>
  );
}
