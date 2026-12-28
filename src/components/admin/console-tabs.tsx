"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TAB_BAR, TAB_ICONS, TAB_LINK, TabIcon } from "@/components/mobile-tab-bar";
import { BUTTON_SECONDARY, LABEL } from "@/components/ui";
import { Link, usePathname } from "@/i18n/navigation";
import type { AdminSectionGroup } from "@/server/admin-nav";
import { ConsoleIcon } from "./console-icon";

/** The dashboard matches exactly; any other entry also covers its sub-pages. */
export function isCurrent(href: string, pathname: string) {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Opens the home of the site as a customer (D66). A plain post, not a link: without the cookie it
 * sets, the home sends the team straight back here. Needs the right of /admin/site, like the
 * route; without it, `children` lead to the dashboard.
 */
export function SiteHome({
  allowed,
  label,
  className,
  children,
}: {
  allowed: boolean;
  /** Tooltip and name, when the content does not say it. */
  label?: string;
  className: string;
  children: ReactNode;
}) {
  const locale = useLocale();
  if (!allowed) {
    return (
      <Link href="/admin" className={className}>
        {children}
      </Link>
    );
  }
  return (
    <form method="post" action="/api/view-as" className="grid">
      <input type="hidden" name="locale" value={locale} />
      <button type="submit" aria-label={label} title={label} className={className}>
        {children}
      </button>
    </form>
  );
}

/**
 * The team's bottom bar on phones (owner request 2026-12-28, D70): Vehicles, Bookings, "+" for a
 * new booking in the middle, Tasks and Menu. The same one in the back office and on the site
 * (public-tab-bar.tsx): staff never see the customers' bar. Tabs a member has no right to are left
 * out; without the fleet, the dashboard takes the first place, so "+" stays in the middle. Menu
 * opens every area as tiles in a sheet from the bottom, above the bar, which stays in view and
 * usable (owner request 2026-12-11): a non-modal dialog, so Escape and a tap outside close it.
 */
export function ConsoleTabs({
  title,
  groups,
  account,
  onSite = false,
}: {
  title: string;
  groups: AdminSectionGroup[];
  /** Theme, language and the person signed in (console-account.tsx). */
  account: ReactNode;
  /** On the site: gives way on the pages that hide the public bar (globals.css). */
  onSite?: boolean;
}) {
  const t = useTranslations("Admin");
  const tb = useTranslations("Admin.tabBar");
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  function openMenu() {
    dialog.current?.show();
    setMenuOpen(true);
    // Non-modal: the focus moves into the sheet by hand, on its close button.
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }
  // A link followed inside the panel: close it on the new page.
  useEffect(() => dialog.current?.close(), [pathname]);

  const all = groups.flatMap((g) => g.items);
  const has = (href: string) => all.some((i) => i.href === href);
  const hasBookings = has("/admin/bookings");
  const canSeeSite = has("/admin/site");
  // The closest area only: the options catalogue (/admin/vehicles/options) is not the Vehicles tab.
  const area = all
    .filter((i) => isCurrent(i.href, pathname))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const isNew = pathname === "/admin/bookings/new";

  const first = has("/admin/vehicles")
    ? { href: "/admin/vehicles", label: t("vehicles"), icon: TAB_ICONS.cars }
    : { href: "/admin", label: tb("home"), icon: TAB_ICONS.home };
  const covered = [first.href, ...(hasBookings ? ["/admin/bookings", "/admin/tasks"] : [])];
  // A back office page no tab covers: the Menu tab stands for it.
  const inMenu = pathname.startsWith("/admin") && !(area && covered.includes(area));

  const tab = (href: string, label: string, icon: string) => (
    <Link
      href={href}
      aria-current={area === href && !isNew ? "page" : undefined}
      className={TAB_LINK}
    >
      <TabIcon d={icon} />
      {label}
    </Link>
  );

  return (
    <>
      <nav
        aria-label={tb("label")}
        {...(onSite ? { "data-public-tabs": "" } : { "data-console-tabs": "" })}
        // "+" is narrower than the labels around it: "Réservations" needs the room.
        className={`${TAB_BAR} ${hasBookings ? "grid-cols-[1fr_1fr_3.25rem_1fr_1fr]" : "grid-cols-2"}`}
      >
        {tab(first.href, first.label, first.icon)}
        {hasBookings && (
          <>
            {tab("/admin/bookings", t("bookings"), TAB_ICONS.bookings)}
            <Link
              href="/admin/bookings/new"
              aria-label={t("newBooking")}
              title={t("newBooking")}
              aria-current={isNew ? "page" : undefined}
              className="grid min-h-14 place-items-center"
            >
              <span
                aria-hidden="true"
                className="bg-primary text-primary-foreground shadow-card grid size-12 place-items-center rounded-full text-3xl leading-none"
              >
                +
              </span>
            </Link>
            {tab("/admin/tasks", t("tasks"), TAB_ICONS.tasks)}
          </>
        )}
        <button
          type="button"
          onClick={() => (menuOpen ? dialog.current?.close() : openMenu())}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          aria-current={inMenu ? "page" : undefined}
          className={TAB_LINK}
        >
          <TabIcon d={TAB_ICONS.menu} />
          {t("menu")}
        </button>
      </nav>

      {/* Dims the page, not the bar (z-50, above it); a tap on it closes the menu. */}
      {menuOpen && (
        <div
          aria-hidden="true"
          onClick={() => dialog.current?.close()}
          className="bg-inverse/50 fixed inset-0 z-[45] md:hidden"
        />
      )}
      <dialog
        ref={dialog}
        aria-label={title}
        onClose={() => setMenuOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") dialog.current?.close();
        }}
        // A sheet rising from the bottom, within thumb reach, ending on the bar (owner request
        // 2026-12-11: the desktop list in a side drawer was awkward on a phone). Tiles, three a row.
        className="bg-background text-foreground rounded-t-panel shadow-raised fixed inset-x-0 top-auto bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-[45] m-0 max-h-[calc(85dvh-3.5rem)] w-full max-w-none overflow-y-auto p-0 md:hidden"
      >
        <div className="space-y-5 px-4 pt-4 pb-4">
          <div className="flex items-center justify-between">
            <p className="text-lg font-semibold">{title}</p>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-control hover:bg-surface min-h-11 px-3 text-sm font-medium"
            >
              {t("menuClose")}
            </button>
          </div>
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <p className={`${LABEL} text-muted mb-2 px-1`}>{g.label}</p>
              <ul className="grid grid-cols-3 gap-2">
                {g.items.map((item) => {
                  const here = isCurrent(item.href, pathname);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={here ? "page" : undefined}
                        className={`rounded-control flex min-h-20 flex-col items-center justify-center gap-1.5 border px-1 py-2 text-center text-sm leading-tight font-medium transition-colors ${
                          here
                            ? "bg-selected text-selected-foreground border-transparent font-semibold"
                            : "bg-surface hover:border-foreground border-transparent"
                        }`}
                      >
                        <ConsoleIcon name={item.icon} />
                        <span className="line-clamp-2 break-words">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {/* The home of the site, no longer a tab (D70). */}
          {canSeeSite && (
            <SiteHome allowed className={`${BUTTON_SECONDARY} w-full`}>
              <TabIcon d={TAB_ICONS.home} />
              {t("viewHome")}
            </SiteHome>
          )}
          <div className="border-t pt-3">{account}</div>
        </div>
      </dialog>
    </>
  );
}
