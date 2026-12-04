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

/** Page title, its description under it, the page's main actions on the right. */
export function ConsolePageHead({
  title,
  description,
  actions,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Under the title: a status line, a back link… */
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 space-y-1">
        <h1 className={PAGE_TITLE}>{title}</h1>
        {description && <p className={DESCRIPTION}>{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
