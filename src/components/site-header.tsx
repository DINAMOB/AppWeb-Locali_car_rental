import Image from "next/image";
import { useTranslations } from "next-intl";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "./locale-switcher";
import { ThemeSwitcher } from "./theme-switcher";
import { NavLink } from "./nav-link";
import { NAV_LINK } from "./ui";
import { HOME_VIEW_PARAM } from "@/lib/home-view";
import { UserMenu } from "./user-menu";

export function SiteHeader() {
  const t = useTranslations("Nav");
  return (
    // Sticky with an opaque background: content scrolling under it must not show through.
    // A dark band in both themes (DESIGN.md, "Plein phare"): dark-island gives its children
    // the dark tokens, so the menus, switchers and logo follow without a dark: class.
    <header
      data-site-header
      className="bg-inverse text-foreground dark-island sticky top-0 z-40 border-b print:hidden"
    >
      <nav
        aria-label={t("mainNav")}
        className="wrap flex min-h-15 items-center gap-3 py-2 sm:gap-6"
      >
        {/* Both logos are rendered; globals.css shows the one that suits the theme. The logo opens
            the home for staff too (owner request): ?view=site skips their redirect to their space. */}
        <Link
          href={{ pathname: "/", query: { [HOME_VIEW_PARAM]: "site" } }}
          className="shrink-0 transition-opacity hover:opacity-75"
        >
          <Image
            src="/brand/logo.png"
            alt={t("logoAlt")}
            width={47}
            height={40}
            className="logo-on-light"
          />
          <Image
            src="/brand/logo-dark.png"
            alt={t("logoAlt")}
            width={47}
            height={40}
            className="logo-on-dark"
          />
        </Link>
        <Suspense
          fallback={
            <Link href="/cars" className={`${NAV_LINK} max-md:hidden`}>
              {t("cars")}
            </Link>
          }
        >
          <NavLink href="/cars" label={t("cars")} className="max-md:hidden" />
        </Suspense>
        {/* The season's tree (season-scene.tsx), when there is one. */}
        <div data-season-toy className="contents" />
        <div className="ml-auto flex items-center gap-2 sm:gap-5">
          {/* Session and current URL are request data: they stream in after the static shell. */}
          <Suspense fallback={null}>
            <LocaleSwitcher />
          </Suspense>
          <ThemeSwitcher />
          <Suspense fallback={null}>
            <UserMenu />
          </Suspense>
        </div>
      </nav>
    </header>
  );
}
