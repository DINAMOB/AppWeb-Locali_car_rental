"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { PushAlertsToggle } from "./admin/push-alerts-toggle";
import { SignOutButton } from "./sign-out-button";

/** Up to two initials from the name ("Camille Hoarau" -> "CH"). */
function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

const ITEM =
  "hover:bg-surface aria-[current=page]:text-link flex min-h-11 items-center px-4 text-sm aria-[current=page]:font-semibold";

/**
 * Header menu of the signed-in user: everything about the person rather than a rental
 * (profile and email, password and security, documents), then sign-out. Closes on Escape,
 * on a click outside and when the page changes.
 */
export function ProfileMenu({
  name,
  email,
  staff,
  pushKey,
  upwards = false,
}: {
  name: string;
  email: string;
  staff: boolean;
  /** Booking alerts on this device (D39): staff with the Bookings right only. */
  pushKey: string | null;
  /** At the foot of the back office menu: the panel opens above the button. */
  upwards?: boolean;
}) {
  const t = useTranslations("Nav");
  const [open, setOpen] = useState(false);
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const pathname = usePathname();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  // A link followed: the menu is shut on the new page (no effect needed, derived from the path).
  const shown = open && openedOn === pathname;

  useEffect(() => {
    if (!shown) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [shown]);

  // Staff: their own profile and security only; rentals and licence are the customers' side.
  const links = staff
    ? [
        { href: "/account/profile", label: t("menu.profile"), hint: t("menu.profileHint") },
        { href: "/account/security", label: t("menu.security"), hint: t("menu.securityHint") },
        // The fleet calendar in their own Google Calendar (D43): asked here, granted by the owner.
        { href: "/admin/calendar", label: t("menu.calendar"), hint: t("menu.calendarHint") },
      ]
    : [
        { href: "/account", label: t("account"), hint: t("menu.accountHint") },
        { href: "/account/profile", label: t("menu.profile"), hint: t("menu.profileHint") },
        { href: "/account/security", label: t("menu.security"), hint: t("menu.securityHint") },
        { href: "/account/documents", label: t("menu.documents"), hint: t("menu.documentsHint") },
        { href: "/help", label: t("menu.help") },
      ];
  const firstName = name.split(/\s+/)[0] ?? name;

  return (
    <div
      ref={root}
      className="relative"
      // Tab past the last link: the menu closes instead of covering the page.
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={shown}
        aria-controls={menuId}
        onClick={() => {
          setOpen(!shown);
          setOpenedOn(pathname);
        }}
        className={`rounded-control hover:bg-surface flex min-h-11 items-center gap-2 px-1.5 ${upwards ? "w-full pr-3" : "sm:pr-3"}`}
      >
        <span
          aria-hidden="true"
          className="season-profile bg-selected text-selected-foreground grid size-9 place-items-center rounded-full text-sm font-semibold"
        >
          {initials(name)}
        </span>
        {/* Named by what it shows (voice control: "click Camille"); phones show only initials. */}
        <span
          className={
            upwards
              ? "min-w-0 flex-1 truncate text-left text-sm font-semibold group-data-folded/nav:sr-only"
              : "max-w-32 truncate text-sm font-medium max-sm:sr-only"
          }
        >
          {upwards ? name : firstName}
        </span>
        <span className="sr-only">, {t("menu.open")}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={`size-4 shrink-0 motion-safe:transition-transform ${upwards ? "group-data-folded/nav:hidden" : "max-sm:hidden"} ${shown === upwards ? "" : "rotate-180"}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div
        id={menuId}
        hidden={!shown}
        // Phones: the button is not at the screen edge; the menu spans the width under the header.
        className={`bg-background shadow-raised rounded-card absolute z-50 w-72 border py-2 ${upwards ? "bottom-full left-0 mb-2 max-md:static max-md:mt-2 max-md:mb-0 max-md:w-auto max-md:shadow-none" : "right-0 mt-2 max-sm:fixed max-sm:inset-x-4 max-sm:top-16 max-sm:mt-0 max-sm:w-auto"}`}
      >
        <div className="border-b px-4 pb-3">
          <p className="truncate font-semibold">{name}</p>
          <p className="text-muted truncate text-sm">{email}</p>
        </div>
        <ul className="py-1">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={pathname === l.href ? "page" : undefined}
                className={`${ITEM} flex-col !items-start justify-center py-2`}
              >
                <span>{l.label}</span>
                {l.hint && <span className="text-muted text-sm font-normal">{l.hint}</span>}
              </Link>
            </li>
          ))}
          {staff && (
            <li className="border-t pt-1">
              <Link href="/admin" className={ITEM}>
                {t("admin")}
              </Link>
            </li>
          )}
        </ul>
        {pushKey && <PushAlertsToggle publicKey={pushKey} />}
        <div className="border-t px-4 pt-2">
          <SignOutButton label={t("signOut")} />
        </div>
      </div>
    </div>
  );
}
