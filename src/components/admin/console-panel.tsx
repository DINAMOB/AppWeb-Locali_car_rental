import type { ReactNode } from "react";
import { DESCRIPTION, PAGE_TITLE } from "@/components/ui";

/*
 * Back office building blocks (DESIGN.md, "Back office"): white panels on the canvas ground,
 * a page head with its main action on the right. Presentation only.
 */

/** A white panel on the canvas: lists, tables, forms, sections of a file. */
export const PANEL = "bg-background rounded-card shadow-card border";

/** Panel with its inner spacing. */
export const PANEL_BODY = `${PANEL} p-4 sm:p-5`;

/** Bar of filters above a list: a white strip, fields in a row from `lg`. */
export const FILTER_BAR = `${PANEL} p-3 sm:p-4`;

/** Round icon badge in front of a panel title or a figure. */
export const ICON_BADGE =
  "bg-surface text-link inline-flex size-10 shrink-0 items-center justify-center rounded-full";

/** Phones: a white strip across the screen, under the page's title (tabs, days, filters). */
export const PHONE_STRIP =
  "max-md:bg-background max-md:mx-[calc(50%-50vw)] max-md:border-b max-md:px-[calc(50vw-50%)]";

/**
 * Top of every back office page: the title, what it is about, the page's actions on the right.
 * Phones: a white bar that stays at the top of the screen, in place of the site header.
 */
export function ConsolePageHead({
  title,
  description,
  back,
  actions,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** The arrow before the title, a link: pages opened from a list. */
  back?: ReactNode;
  actions?: ReactNode;
  /** Under the title: a status line, a back link… */
  children?: ReactNode;
}) {
  return (
    <header
      data-console-head
      className={`${PHONE_STRIP} flex items-center justify-between gap-x-6 gap-y-3 max-md:sticky max-md:top-0 max-md:z-30 max-md:-mt-[max(0.75rem,env(safe-area-inset-top))] max-md:min-h-15 max-md:gap-2 max-md:pt-[calc(0.5rem+env(safe-area-inset-top))] max-md:pb-2 md:flex-wrap md:items-end print:static`}
    >
      <div className="flex min-w-0 items-center gap-1">
        {back}
        <div className="min-w-0 md:space-y-1">
          <h1 className={PAGE_TITLE}>{title}</h1>
          {description && (
            <p
              className={`${DESCRIPTION} max-md:text-sm ${typeof description === "string" && description.length > 60 ? "max-md:hidden" : ""}`}
            >
              {description}
            </p>
          )}
          {children}
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 md:gap-3">
          {actions}
        </div>
      )}
    </header>
  );
}
