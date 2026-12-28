"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { HOME_VIEW_PARAM } from "@/lib/home-view";

// The base both bars share (public site and back office, admin/console-nav.tsx): fixed at the
// bottom, phones only.
export const TAB_BAR =
  "bg-background shadow-card fixed inset-x-0 bottom-0 z-50 grid border-t pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden print:hidden";
export const TAB =
  "flex min-h-14 flex-col items-center justify-center gap-1 border-t-2 border-transparent text-sm leading-tight max-[350px]:text-xs font-medium";
/** A tab that is a page: orange top border and ink text when it is the current one. */
export const TAB_LINK = `${TAB} text-muted aria-[current=page]:border-accent aria-[current=page]:text-foreground aria-[current=page]:font-semibold`;

export const TAB_ICONS = {
  home: "M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5",
  cars: "M4 16.5V13l2-5h12l2 5v3.5M4 16.5h16M7.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0",
  calendar: "M4 6.5h16V20H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4",
  bookings: "M4 6.5h16V20H4zM4 10.5h16M8 14h3M8 17h6M8.5 3.5v4M15.5 3.5v4",
  tasks: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  menu: "M4 7h16M4 12h16M4 17h16",
  admin: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
} as const;

/** The client home, also for staff: without ?view=site the home sends them to their space. */
export const SITE_HOME = { pathname: "/", query: { [HOME_VIEW_PARAM]: "site" } } as const;

// Four entries max: beyond that labels truncate and targets get too small for a thumb.
// No "book" tab (owner request): the dates are chosen on the home page and on /cars.
const TABS = [
  { href: "/", key: "home", icon: TAB_ICONS.home },
  {
    href: "/cars",
    key: "cars",
    icon: TAB_ICONS.cars,
  },
  { href: "/account", key: "account", icon: TAB_ICONS.account },
] as const;

/**
 * Bottom navigation, phones only (hidden from md up, where the header suffices). Always shown,
 * on every public page (owner request: it used to hide on the home page until a scroll). Staff
 * get a fourth tab, Admin (owner request 2026-12-11), and Home opens the client home for them too.
 */
export function MobileTabBar({ staff = false }: { staff?: boolean }) {
  const t = useTranslations("Tabs");
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label={t("label")}
      data-public-tabs
      className={`${TAB_BAR} ${staff ? "grid-cols-4" : "grid-cols-3"}`}
    >
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={staff && tab.href === "/" ? SITE_HOME : tab.href}
          aria-current={isActive(tab.href) ? "page" : undefined}
          className={TAB_LINK}
        >
          {/* The account tab wears the season's hat (globals.css). */}
          <span className={tab.key === "account" ? "season-profile" : undefined}>
            <TabIcon d={tab.icon} />
          </span>
          {t(tab.key)}
        </Link>
      ))}
      {staff && (
        <Link href="/admin" className={TAB_LINK}>
          <TabIcon d={TAB_ICONS.admin} />
          {t("admin")}
        </Link>
      )}
    </nav>
  );
}

export function TabIcon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
