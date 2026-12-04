"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { LABEL } from "@/components/ui";
import { CONSOLE_NAV_COOKIE } from "@/lib/console-nav";
import { Link, usePathname } from "@/i18n/navigation";
import type { AdminSectionGroup } from "@/server/admin-nav";
import { ConsoleIcon } from "./console-icon";

/** The dashboard matches exactly; any other entry also covers its sub-pages. */
function isCurrent(href: string, pathname: string) {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

const ITEM =
  "rounded-control flex min-h-10 items-center gap-3 px-3 text-sm font-medium transition-colors";
// Current area: a filled ink pill, like the other selected states (bg-selected). Two class
// sets, not aria variants, so hovering the current area never repaints it.
const ITEM_IDLE = `${ITEM} text-muted hover:bg-surface hover:text-foreground`;
const ITEM_CURRENT = `${ITEM} bg-selected text-selected-foreground shadow-card font-semibold`;

/**
 * The menu's groups, each folding under its heading (owner request: closed by default on wide
 * screens, all open in the phone drawer). The
 * group holding the current page opens by itself; a group the user opened or closed keeps that
 * choice while they move between pages. Folded rail: no headings, every icon shown.
 */
function GroupList({
  groups,
  pathname,
  folded = false,
  allOpen = false,
}: {
  groups: AdminSectionGroup[];
  pathname: string;
  /** Phone drawer (owner request): every group open at first, each one still foldable. */
  allOpen?: boolean;
  /** Icons only: labels stay for screen readers and show as a tooltip on hover. */
  folded?: boolean;
}) {
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const id = useId();
  return (
    <div className={folded ? "space-y-3" : "space-y-1"}>
      {groups.map((g, i) => {
        const holdsCurrent = g.items.some((item) => isCurrent(item.href, pathname));
        const open = folded || (chosen[g.label] ?? (allOpen || holdsCurrent));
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
 * kind of work. Phones (meeting of 2026-12-04): a "Menu" button at the top left, naming the
 * current area, opens every area in a drawer from the left (a modal dialog: focus trapped,
 * Escape closes it). No bottom bar: the screen is left to the figures.
 */
export function ConsoleNav({
  title,
  groups,
  initialFolded = false,
}: {
  title: string;
  groups: AdminSectionGroup[];
  /** From the cookie, so a folded menu does not unfold for a moment on each page. */
  initialFolded?: boolean;
}) {
  const t = useTranslations("Admin");
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [folded, setFolded] = useState(initialFolded);
  function toggle() {
    const next = !folded;
    setFolded(next);
    document.cookie = `${CONSOLE_NAV_COOKIE}=${next ? "folded" : "open"}; path=/; max-age=31536000; samesite=lax`;
  }
  // A link followed inside the panel: close it on the new page.
  useEffect(() => dialog.current?.close(), [pathname]);

  const all = groups.flatMap((g) => g.items);
  const current = all.find((i) => isCurrent(i.href, pathname));

  return (
    <>
      {/* Docked to the left edge, full height under the night header (61 px: min-h-15 and
          its border), its own scroll. Folds to a rail of icons. */}
      <nav
        aria-label={title}
        className={`bg-background flex flex-col border-r motion-safe:transition-[width] motion-safe:duration-200 max-md:hidden md:sticky md:top-[calc(3.75rem+1px)] md:h-[calc(100dvh-3.75rem-1px)] md:shrink-0 md:self-start print:hidden ${folded ? "md:w-[4.5rem]" : "md:w-64"}`}
      >
        <div className={`flex border-b p-3 ${folded ? "justify-center" : "justify-end"}`}>
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!folded}
            aria-label={folded ? t("menuExpand") : t("menuCollapse")}
            title={folded ? t("menuExpand") : t("menuCollapse")}
            className="text-muted hover:bg-surface hover:text-foreground rounded-control grid size-9 place-items-center border transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              className={`size-4 motion-safe:transition-transform ${folded ? "rotate-180" : ""}`}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-x-hidden overflow-y-auto p-3 [&::-webkit-scrollbar]:w-1.5">
          <GroupList groups={groups} pathname={pathname} folded={folded} />
        </div>
      </nav>

      {/* Small screens: the side menu gives way to this button, top left. */}
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
        className="rounded-control bg-background hover:bg-surface flex min-h-11 items-center gap-2 self-start border px-3 text-sm font-medium md:hidden print:hidden"
      >
        <MenuIcon className="size-5" />
        {t("menu")}
        {current && <span className="text-muted font-normal">· {current.label}</span>}
      </button>

      <dialog
        ref={dialog}
        aria-label={title}
        // Click on the dimmed backdrop (the dialog element itself, outside the panel): close.
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="bg-background text-foreground backdrop:bg-inverse/50 m-0 h-dvh max-h-none w-[85vw] max-w-xs p-0 md:hidden"
      >
        <div className="space-y-4 p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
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
          <GroupList groups={groups} pathname={pathname} allOpen />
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
  const deeper = item && pathname !== item.href;
  return (
    <nav aria-label={t("breadcrumb")} className="text-muted text-sm max-md:hidden print:hidden">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <li>
          <Link href="/admin" className="hover:text-link inline-block py-1">
            {title}
          </Link>
        </li>
        {group && item && item.href !== "/admin" && (
          <>
            <li aria-hidden="true">›</li>
            <li>{group.label}</li>
            <li aria-hidden="true">›</li>
            <li>
              {deeper ? (
                <Link href={item.href} className="hover:text-link inline-block py-1">
                  {item.label}
                </Link>
              ) : (
                <span aria-current="page" className="text-foreground font-medium">
                  {item.label}
                </span>
              )}
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

function MenuIcon({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}
