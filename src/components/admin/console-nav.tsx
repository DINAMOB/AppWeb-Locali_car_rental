"use client";

import { useLocale, useTranslations } from "next-intl";
import Image from "next/image";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_SECONDARY, LABEL } from "@/components/ui";
import { CONSOLE_NAV_COOKIE } from "@/lib/console-nav";
import { Link, usePathname } from "@/i18n/navigation";
import type { AdminSectionGroup } from "@/server/admin-nav";
import { TAB_BAR, TAB_ICONS, TAB_LINK, TabIcon } from "@/components/mobile-tab-bar";
import { ConsoleIcon } from "./console-icon";

/** The dashboard matches exactly; any other entry also covers its sub-pages. */
function isCurrent(href: string, pathname: string) {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

const ITEM =
  "rounded-control flex min-h-11 items-center gap-3 px-3 text-[0.9375rem] font-medium transition-colors";
// Current area: a filled ink pill, like the other selected states (bg-selected). Two class
// sets, not aria variants, so hovering the current area never repaints it.
const ITEM_IDLE = `${ITEM} text-muted hover:bg-surface hover:text-foreground`;
const ITEM_CURRENT = `${ITEM} bg-selected text-selected-foreground shadow-card font-semibold`;

/**
 * The menu's groups, each folding under its heading (owner request: closed by default on wide
 * screens). The
 * group holding the current page opens by itself; a group the user opened or closed keeps that
 * choice while they move between pages. Folded rail: no headings, every icon shown.
 */
function GroupList({
  groups,
  pathname,
  folded = false,
}: {
  groups: AdminSectionGroup[];
  pathname: string;
  /** Icons only: labels stay for screen readers and show as a tooltip on hover. */
  folded?: boolean;
}) {
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const id = useId();
  return (
    <div className={folded ? "space-y-3" : "space-y-1"}>
      {groups.map((g, i) => {
        const holdsCurrent = g.items.some((item) => isCurrent(item.href, pathname));
        const open = folded || (chosen[g.label] ?? holdsCurrent);
        const listId = `${id}-${i}`;
        return (
          <div key={g.label}>
            {folded ? (
              <>
                <p className="sr-only">{g.label}</p>
                {i > 0 && <hr aria-hidden="true" className="mx-2 mb-3" />}
              </>
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setChosen((c) => ({ ...c, [g.label]: !open }))}
                className={`${LABEL} text-muted hover:text-foreground rounded-control flex min-h-9 w-full items-center justify-between px-3 text-left transition-colors`}
              >
                {g.label}
                <svg
                  viewBox="0 0 24 24"
                  className={`size-4 shrink-0 motion-safe:transition-transform ${open ? "" : "-rotate-90"}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            )}
            {/* Height eases open with the 0fr → 1fr grid trick; a closed list is inert, so its
                links leave the tab order. */}
            <div
              id={listId}
              inert={!open}
              className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
            >
              <ul
                className={`-mx-1 space-y-0.5 overflow-hidden px-1 ${open && !folded ? "pb-3" : ""}`}
              >
                {g.items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={folded ? item.label : undefined}
                      aria-current={isCurrent(item.href, pathname) ? "page" : undefined}
                      className={`${isCurrent(item.href, pathname) ? ITEM_CURRENT : ITEM_IDLE} ${folded ? "justify-center px-0" : ""}`}
                    >
                      <ConsoleIcon name={item.icon} />
                      <span className={folded ? "sr-only" : "truncate"}>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Opens the home of the site as a customer (D66). A plain post, not a link: without the cookie it
 * sets, the home sends the team straight back here. Needs the right of /admin/site, like the
 * route; without it, `children` lead to the dashboard.
 */
function SiteHome({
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
 * Back office navigation, like a hosting console. From md up: a sticky side menu grouped by
 * kind of work. Phones (owner request, 2026-12-10, replacing the "Menu" button at the top left
 * of 2026-12-04): a bottom bar on the public site's base, Home, Bookings, Menu and Profile;
 * Menu opens every area as tiles in a sheet from the bottom, above the bar, which stays in view
 * and usable (owner request 2026-12-11): a non-modal dialog, so Escape and a tap outside close it.
 */
export function ConsoleNav({
  title,
  groups,
  initialFolded = false,
  account,
}: {
  title: string;
  groups: AdminSectionGroup[];
  /** From the cookie, so a folded menu does not unfold for a moment on each page. */
  initialFolded?: boolean;
  /** Theme, language and the person signed in (console-account.tsx). */
  account: ReactNode;
}) {
  const t = useTranslations("Admin");
  const tb = useTranslations("Admin.tabBar");
  const tn = useTranslations("Nav");
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  function openMenu() {
    dialog.current?.show();
    setMenuOpen(true);
    // Non-modal: the focus moves into the sheet by hand, on its close button.
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }
  const [folded, setFolded] = useState(initialFolded);
  function toggle() {
    const next = !folded;
    setFolded(next);
    document.cookie = `${CONSOLE_NAV_COOKIE}=${next ? "folded" : "open"}; path=/; max-age=31536000; samesite=lax`;
  }
  // A link followed inside the panel: close it on the new page.
  useEffect(() => dialog.current?.close(), [pathname]);

  const all = groups.flatMap((g) => g.items);
  const hasBookings = all.some((i) => i.href === "/admin/bookings");
  const canSeeSite = all.some((i) => i.href === "/admin/site");
  // A page the Tasks tab does not cover (the dashboard and the bookings included): the Menu tab
  // stands for it.
  const inMenu = !(hasBookings && isCurrent("/admin/tasks", pathname));

  return (
    <>
      {/* Docked to the left edge, the full height of the screen, its own scroll. Folds to a rail
          of icons. data-console-nav: globals.css hides the site header beside it. */}
      <nav
        aria-label={title}
        data-console-nav
        data-folded={folded ? "" : undefined}
        className={`group/nav bg-background flex flex-col border-r motion-safe:transition-[width] motion-safe:duration-200 max-md:hidden md:sticky md:top-0 md:z-30 md:h-dvh md:shrink-0 md:self-start print:hidden ${folded ? "md:w-[4.5rem]" : "md:w-64"}`}
      >
        <div
          className={`flex items-center gap-1 px-3 pt-4 pb-2 ${folded ? "flex-col" : "justify-between"}`}
        >
          {/* The logo opens the home of the site for staff too (owner request). */}
          <SiteHome
            allowed={canSeeSite}
            label={t("viewHome")}
            className="shrink-0 px-1 transition-opacity hover:opacity-75"
          >
            <Image
              src="/brand/logo.png"
              alt={tn("logoAlt")}
              width={52}
              height={44}
              className="logo-on-light"
            />
            <Image
              src="/brand/logo-dark.png"
              alt={tn("logoAlt")}
              width={52}
              height={44}
              className="logo-on-dark"
            />
          </SiteHome>
          <div className={`flex items-center gap-1 ${folded ? "flex-col" : ""}`}>
            {/* New booking, always at hand (owner request). Phones: middle of the bottom bar. */}
            {hasBookings && (
              <Link
                href="/admin/bookings/new"
                aria-label={t("newBooking")}
                title={t("newBooking")}
                data-tour="new-booking-fab"
                className="bg-primary text-primary-foreground rounded-control grid size-11 place-items-center transition-transform motion-safe:hover:scale-105"
              >
                <LineIcon name="plus" />
              </Link>
            )}
            <button
              type="button"
              onClick={toggle}
              aria-expanded={!folded}
              aria-label={folded ? t("menuExpand") : t("menuCollapse")}
              title={folded ? t("menuExpand") : t("menuCollapse")}
              className="text-muted hover:bg-surface hover:text-foreground rounded-control grid size-11 place-items-center transition-colors"
            >
              <svg
                viewBox="0 0 24 24"
                className={`size-5 motion-safe:transition-transform ${folded ? "rotate-180" : ""}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 4h16v16H4zM9 4v16M16 9l-3 3 3 3" />
              </svg>
            </button>
          </div>
        </div>
        {/* The home of the site, said in words (owner request 2026-12-25). */}
        {canSeeSite && (
          <div className="px-3 pt-1 pb-2">
            <SiteHome
              allowed
              label={folded ? t("viewHome") : undefined}
              className={`${BUTTON_SECONDARY} w-full ${folded ? "px-0!" : ""}`}
            >
              <TabIcon d={TAB_ICONS.home} />
              {!folded && t("viewHome")}
            </SiteHome>
          </div>
        )}
        <div className="flex-1 overflow-x-hidden overflow-y-auto p-3 [&::-webkit-scrollbar]:w-1.5">
          <GroupList groups={groups} pathname={pathname} folded={folded} />
        </div>
        <div className="border-t p-3">{account}</div>
      </nav>

      {/* Small screens: the side menu gives way to a bottom bar on the public site's base. */}
      <nav
        aria-label={tb("label")}
        // Five columns on a phone: sentence case, so every label fits its fifth of the width.
        data-console-tabs
        className={`${TAB_BAR} ${hasBookings ? "grid-cols-5" : "grid-cols-3"}`}
      >
        {/* Home: the client home (owner request 2026-12-11); the dashboard is in the Menu. */}
        <SiteHome allowed={canSeeSite} className={TAB_LINK}>
          <TabIcon d={TAB_ICONS.home} />
          {tb("home")}
        </SiteHome>
        {/* Tasks (owner request 2026-12-24): in place of the Bookings tab, which is in the Menu. */}
        {hasBookings && (
          <Link
            href="/admin/tasks"
            aria-current={isCurrent("/admin/tasks", pathname) ? "page" : undefined}
            className={TAB_LINK}
          >
            <TabIcon d={TAB_ICONS.tasks} />
            {t("tasks")}
          </Link>
        )}
        {/* New booking (owner request 2026-12-11): in the middle of the bar rather than floating
            over the page, where it covered figures. Same right as the Tasks tab. */}
        {hasBookings && (
          <Link
            href="/admin/bookings/new"
            aria-label={t("newBooking")}
            title={t("newBooking")}
            aria-current={pathname === "/admin/bookings/new" ? "page" : undefined}
            className="grid min-h-14 place-items-center"
          >
            <span
              aria-hidden="true"
              className="bg-primary text-primary-foreground shadow-card grid size-12 place-items-center rounded-full text-3xl leading-none"
            >
              +
            </span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => (menuOpen ? dialog.current?.close() : openMenu())}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          // Lit like a current tab when the page is one the other tabs do not cover.
          aria-current={inMenu ? "page" : undefined}
          className={TAB_LINK}
        >
          <TabIcon d={TAB_ICONS.menu} />
          {t("menu")}
        </button>
        <Link href="/account/profile" className={TAB_LINK}>
          {/* Wears the season's hat (globals.css). */}
          <span className="season-profile">
            <TabIcon d={TAB_ICONS.account} />
          </span>
          {tb("profile")}
        </Link>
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
          <div className="border-t pt-3">{account}</div>
        </div>
      </dialog>
    </>
  );
}

/** "Administration › Group › Area" above the page, from the same list as the menu. */
export function ConsoleBreadcrumb({
  title,
  groups,
}: {
  title: string;
  groups: AdminSectionGroup[];
}) {
  const t = useTranslations("Admin");
  const pathname = usePathname();
  const group = groups.find((g) => g.items.some((i) => isCurrent(i.href, pathname)));
  const item = group?.items.find((i) => isCurrent(i.href, pathname));
  // On an area itself, the lit entry of the menu already says where one is.
  if (!group || !item || pathname === item.href) return null;
  return (
    <nav aria-label={t("breadcrumb")} className="text-muted text-sm max-md:hidden print:hidden">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <li>
          <Link href="/admin" className="hover:text-link inline-block py-1">
            {title}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li>{group.label}</li>
        <li aria-hidden="true">›</li>
        <li>
          <Link href={item.href} className="hover:text-link inline-block py-1">
            {item.label}
          </Link>
        </li>
      </ol>
    </nav>
  );
}
