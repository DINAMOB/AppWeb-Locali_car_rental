"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { LABEL } from "@/components/ui";
import { Link, usePathname } from "@/i18n/navigation";
import type { AdminSection, AdminSectionGroup } from "@/server/admin-nav";
import { ConsoleIcon } from "./console-icon";

/** The dashboard matches exactly; any other entry also covers its sub-pages. */
function isCurrent(href: string, pathname: string) {
  return href === "/admin"
    ? pathname === "/admin"
    : pathname === href || pathname.startsWith(`${href}/`);
}

const ITEM =
  "rounded-control hover:bg-surface aria-[current=page]:bg-surface aria-[current=page]:text-foreground text-muted hover:text-foreground relative flex min-h-10 items-center gap-3 px-3 text-sm font-medium transition-colors aria-[current=page]:font-semibold aria-[current=page]:before:bg-accent aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-2 aria-[current=page]:before:left-0 aria-[current=page]:before:w-0.5 aria-[current=page]:before:rounded-full";

function GroupList({ groups, pathname }: { groups: AdminSectionGroup[]; pathname: string }) {
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <div key={g.label} className="space-y-1">
          <p className={`${LABEL} text-muted px-3 pb-1`}>{g.label}</p>
          <ul className="space-y-0.5">
            {g.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isCurrent(item.href, pathname) ? "page" : undefined}
                  className={ITEM}
                >
                  <ConsoleIcon name={item.icon} />
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * Back office navigation, like a hosting console. From md up: a sticky side menu grouped by
 * kind of work. Phones: a bottom bar with the daily pages and a "Menu" button opening every
 * area in a full-height panel (a modal dialog: focus trapped, Escape closes it).
 */
export function ConsoleNav({ title, groups }: { title: string; groups: AdminSectionGroup[] }) {
  const t = useTranslations("Admin");
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  // A link followed inside the panel: close it on the new page.
  useEffect(() => dialog.current?.close(), [pathname]);

  const all = groups.flatMap((g) => g.items);
  const current = all.find((i) => isCurrent(i.href, pathname));
  const quick: AdminSection[] = all.slice(0, 3);
  const inMenu = !quick.some((q) => isCurrent(q.href, pathname));

  return (
    <>
      <nav
        aria-label={title}
        className="max-md:hidden md:sticky md:top-20 md:max-h-[calc(100dvh-6rem)] md:w-56 md:shrink-0 md:overflow-y-auto md:pr-2 print:hidden"
      >
        <GroupList groups={groups} pathname={pathname} />
      </nav>

      {/* Small screens: the side menu gives way to this button, where the menu was, and to the
          bottom bar. Both open the same panel with every area. */}
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
        className="rounded-control hover:bg-surface flex min-h-11 items-center gap-2 self-start border px-3 text-sm font-medium md:hidden print:hidden"
      >
        <MenuIcon className="size-5" />
        {t("menu")}
        {current && <span className="text-muted font-normal">· {current.label}</span>}
      </button>

      <nav
        aria-label={title}
        className="bg-background shadow-card fixed inset-x-0 bottom-0 z-50 grid grid-cols-4 border-t pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      >
        {quick.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isCurrent(item.href, pathname) ? "page" : undefined}
            className="text-muted aria-[current=page]:border-accent aria-[current=page]:text-link flex min-h-14 flex-col items-center justify-center gap-1 border-t-2 border-transparent px-1 text-center text-xs leading-tight font-medium aria-[current=page]:font-semibold"
          >
            <ConsoleIcon name={item.icon} className="size-6" />
            <span className="line-clamp-1">
              {item.href === "/admin" ? t("homeShort") : item.label}
            </span>
          </Link>
        ))}
        <button
          type="button"
          onClick={() => dialog.current?.showModal()}
          aria-haspopup="dialog"
          className={`flex min-h-14 flex-col items-center justify-center gap-1 border-t-2 text-xs font-medium ${inMenu ? "border-accent text-link font-semibold" : "text-muted border-transparent"}`}
        >
          <MenuIcon className="size-6" />
          {t("menu")}
        </button>
      </nav>

      <dialog
        ref={dialog}
        aria-label={title}
        // Click on the dimmed backdrop (the dialog element itself, outside the panel): close.
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        className="bg-background text-foreground backdrop:bg-inverse/50 m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-2xl p-0 md:hidden"
      >
        <div className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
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
          <GroupList groups={groups} pathname={pathname} />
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
    <nav aria-label={t("breadcrumb")} className="text-muted text-sm print:hidden">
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
