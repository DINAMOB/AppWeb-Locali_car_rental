"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

// Three entries max: beyond that labels truncate and targets get too small for a thumb.
const TABS = [
  { href: "/", key: "home", icon: "M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5" },
  {
    href: "/cars",
    key: "cars",
    icon: "M4 16.5V13l2-5h12l2 5v3.5M4 16.5h16M7.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  },
  {
    href: "/account/bookings",
    key: "myBooking",
    icon: "M4 6h16v5a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z",
  },
] as const;

/** Bottom navigation, phones only (hidden from md up, where the header suffices). */
export function MobileTabBar() {
  const t = useTranslations("Tabs");
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label={t("home")}
      className="bg-background fixed inset-x-0 bottom-0 z-50 grid grid-cols-3 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={isActive(tab.href) ? "page" : undefined}
          className="text-muted aria-[current=page]:border-accent aria-[current=page]:text-selected flex min-h-14 flex-col items-center justify-center gap-1 border-t-2 border-transparent text-xs aria-[current=page]:font-semibold"
        >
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
            <path d={tab.icon} />
          </svg>
          {t(tab.key)}
        </Link>
      ))}
    </nav>
  );
}
