import { useId, type ReactNode } from "react";
import { PANEL } from "@/components/admin/console-panel";
import { SECTION_TITLE } from "@/components/ui";

/*
 * Long back office forms (vehicle, discount): one white panel per numbered section, and the
 * save button in a bar that stays at the bottom of the screen. Presentation only; works in
 * Server and Client Components.
 */

/** One numbered section of a long form. */
export function FormSection({
  number,
  title,
  description,
  children,
  className = "",
}: {
  number?: number;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`${PANEL} space-y-4 p-4 sm:p-5 ${className}`}>
      <div className="flex items-start gap-3">
        {number !== undefined && (
          <span
            aria-hidden="true"
            className="bg-selected text-selected-foreground inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums"
          >
            {number}
          </span>
        )}
        <div className="min-w-0 space-y-1 pt-0.5">
          <h2 id={id} className={SECTION_TITLE}>
            {title}
          </h2>
          {description && <p className="text-muted text-sm">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/** The form's buttons, kept in view at the bottom of the screen while scrolling the form. */
export function SaveBar({ children }: { children: ReactNode }) {
  return (
    <div
      className={`${PANEL} shadow-raised sticky bottom-3 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:p-4 print:static`}
    >
      {children}
    </div>
  );
}
