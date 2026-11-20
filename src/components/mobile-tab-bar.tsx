"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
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
    href: "/account",
    key: "account",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0",
  },
] as const;

/** Scroll distance (px) after which the bar shows on the home page. */
const HOME_REVEAL_AFTER = 80;

function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}

/**
 * Bottom navigation, phones only (hidden from md up, where the header suffices).
 * On the home page it stays out of the way of the hero and the booking panel until the
 * visitor scrolls down; elsewhere it is always shown.
 */
export function MobileTabBar() {
  const t = useTranslations("Tabs");
  const pathname = usePathname();
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    () => window.scrollY > HOME_REVEAL_AFTER,
    () => false, // server render: top of the page
  );
  const hidden = pathname === "/" && !scrolled;
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label={t("label")}
      data-public-tabs
      // inert: links slid off screen must not be reachable with the keyboard either.
      inert={hidden}
      className={`bg-background shadow-card fixed inset-x-0 bottom-0 z-50 grid grid-cols-3 border-t pb-[env(safe-area-inset-bottom)] motion-safe:transition-transform motion-safe:duration-200 md:hidden print:hidden ${hidden ? "translate-y-full" : "translate-y-0"}`}
    >
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={isActive(tab.href) ? "page" : undefined}
          className="text-muted aria-[current=page]:border-accent aria-[current=page]:text-link flex min-h-14 flex-col items-center justify-center gap-1 border-t-2 border-transparent text-xs font-medium tracking-[0.04em] uppercase aria-[current=page]:font-semibold"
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
