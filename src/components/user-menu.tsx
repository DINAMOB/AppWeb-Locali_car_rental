import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSession } from "@/server/auth";
import { isAdmin } from "@/server/roles";
import { SignOutButton } from "./sign-out-button";

export async function UserMenu() {
  const [t, session] = await Promise.all([getTranslations("Nav"), getSession()]);

  if (!session) {
    return (
      <>
        <Link href="/sign-in">{t("signIn")}</Link>
        <Link href="/sign-up" className="bg-primary text-primary-foreground rounded px-3 py-1">
          {t("signUp")}
        </Link>
      </>
    );
  }

  return (
    <>
      {isAdmin(session.user) && <Link href="/admin">{t("admin")}</Link>}
      <Link href="/account">{t("account")}</Link>
      <SignOutButton label={t("signOut")} />
    </>
  );
}
