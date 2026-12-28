"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import { useId, useState, type ReactNode } from "react";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_SECONDARY, LABEL } from "@/components/ui";
import { CONSOLE_NAV_COOKIE } from "@/lib/console-nav";
import { Link, usePathname } from "@/i18n/navigation";
import type { AdminSectionGroup } from "@/server/admin-nav";
import { TAB_ICONS, TabIcon } from "@/components/mobile-tab-bar";
import { ConsoleIcon } from "./console-icon";
import { ConsoleTabs, isCurrent, SiteHome } from "./console-tabs";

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
 * Back office navigation, like a hosting console. From md up: a sticky side menu grouped by
 * kind of work. Phones: the team's bottom bar (console-tabs.tsx).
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
  const tn = useTranslations("Nav");
  const pathname = usePathname();
  const [folded, setFolded] = useState(initialFolded);
  function toggle() {
    const next = !folded;
    setFolded(next);
    document.cookie = `${CONSOLE_NAV_COOKIE}=${next ? "folded" : "open"}; path=/; max-age=31536000; samesite=lax`;
  }
  const all = groups.flatMap((g) => g.items);
  const hasBookings = all.some((i) => i.href === "/admin/bookings");
  const canSeeSite = all.some((i) => i.href === "/admin/site");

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

      {/* Small screens: the side menu gives way to a bottom bar. */}
      <ConsoleTabs title={title} groups={groups} account={account} />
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
