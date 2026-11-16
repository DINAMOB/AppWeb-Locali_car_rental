import { getTranslations } from "next-intl/server";
import { BUTTON_PRIMARY_SMALL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { getSession } from "@/server/auth";
import { isAdmin, mustSetUpTwoFactor } from "@/server/roles";

/**
 * Band under the header, on every page, for an admin whose account is not protected yet: the back
 * office stays closed until two-step verification is on or they sign in with a passkey
 * (requireAdmin). Same rule as there, so the band and the lock never disagree. Production only,
 * like the rule itself.
 */
export async function AdminSecurityBanner() {
  const session = await getSession();
  if (!session || !isAdmin(session.user)) return null;
  const passkey = session.session.passkeySignIn === true;
  if (!mustSetUpTwoFactor(session.user, env.NODE_ENV === "production", passkey)) return null;
  const t = await getTranslations("Security.banner");
  return (
    <div role="region" aria-label={t("label")} className="bg-inverse text-inverse-foreground">
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
        <p className="text-sm">
          <strong className="text-inverse-accent">{t("title")}</strong> {t("text")}
        </p>
        <Link href="/account/security?required=1" className={BUTTON_PRIMARY_SMALL}>
          {t("action")}
        </Link>
      </div>
    </div>
  );
}
