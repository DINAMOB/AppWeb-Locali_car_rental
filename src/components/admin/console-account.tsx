import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LineIcon } from "@/components/line-icon";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { ProfileMenu } from "@/components/profile-menu";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Link } from "@/i18n/navigation";
import { getSession } from "@/server/auth";
import { isAdmin, isDeveloper } from "@/server/roles";
import { staffPushKey } from "@/server/staff-push";

/**
 * Foot of the back office menu: theme, language, the developer space, then the person signed in.
 * The site header, which has them elsewhere, does not show in the back office. The texts come
 * from the layout ("Nav", "StaffAlerts").
 */
export async function ConsoleAccount() {
  const [t, session] = await Promise.all([getTranslations("Nav"), getSession()]);
  if (!session) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1 group-data-folded/nav:flex-col">
        <ThemeSwitcher />
        <div className="group-data-folded/nav:hidden">
          <Suspense fallback={null}>
            <LocaleSwitcher />
          </Suspense>
        </div>
      </div>
      {isDeveloper(session.user) && (
        <Link
          href="/developer"
          title={t("dev")}
          className="text-muted hover:bg-surface hover:text-foreground rounded-control flex min-h-11 items-center gap-3 px-3 text-sm font-medium transition-colors"
        >
          <LineIcon name="sliders" className="size-5" />
          <span className="group-data-folded/nav:sr-only">{t("dev")}</span>
        </Link>
      )}
      <ProfileMenu
        name={session.user.name}
        email={session.user.email}
        staff={isAdmin(session.user)}
        pushKey={await staffPushKey(session)}
        upwards
      />
    </div>
  );
}
