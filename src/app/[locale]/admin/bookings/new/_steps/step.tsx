import type { ReactNode } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";

/** URL parameter of the step shown on a phone (owner request: one step per screen, no scrolling). */
export const STEP_PARAM = "step";
export type StepNumber = 1 | 2 | 3;

/**
 * On a phone, only the active step is shown, with its Previous / Next links; on a wider screen,
 * all the steps reached stay on one page as before.
 */
export function Step({
  number,
  title,
  active,
  nav,
  children,
}: {
  /** Place of the step, in a round badge before its title. */
  number: StepNumber;
  title: string;
  active: boolean;
  nav: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={`bg-background rounded-card shadow-card space-y-4 border p-4 sm:p-6 ${active ? "" : "max-sm:hidden"}`}
    >
      <h2 className={`${SECTION_TITLE} flex items-center gap-3`}>
        <span
          aria-hidden="true"
          className="bg-selected text-selected-foreground grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
      {nav}
    </section>
  );
}

export function StepNav({
  previous,
  next,
  labels,
}: {
  previous: string | null;
  next: string | null;
  labels: { previous: string; next: string };
}) {
  if (!previous && !next) return null;
  return (
    <nav className="flex items-center justify-between gap-3 border-t pt-4 sm:hidden">
      {previous ? (
        <Link href={previous} className={BUTTON_SECONDARY}>
          <span aria-hidden="true">←</span> {labels.previous}
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link href={next} className={BUTTON_PRIMARY}>
          {labels.next} <span aria-hidden="true">→</span>
        </Link>
      )}
    </nav>
  );
}
