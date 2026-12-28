import type { ReactNode } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { STAGES, stageOf, type StepNumber } from "@/lib/agency-steps";

/** The step on screen, with its Previous / Next links. */
export function Step({
  title,
  nav,
  children,
}: {
  title: string;
  nav: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby="step-title"
      className="bg-background rounded-card shadow-card space-y-4 border p-4 sm:p-6"
    >
      <h2 id="step-title" className={SECTION_TITLE}>
        {title}
      </h2>
      {children}
      {nav}
    </section>
  );
}

/** Where one is in the whole rental, from the customer to the signed contract. */
export function StepProgress({
  step,
  labels,
}: {
  step: StepNumber;
  labels: { count: string; stages: Record<(typeof STAGES)[number], string> };
}) {
  const now = stageOf(step);
  return (
    <div className="space-y-2">
      <p className="text-[0.9375rem] font-semibold tabular-nums">{labels.count}</p>
      <ol className="grid grid-cols-5 gap-1.5">
        {STAGES.map((s, i) => (
          <li
            key={s}
            aria-current={i === now ? "step" : undefined}
            className={`border-t-4 pt-1.5 text-sm ${i <= now ? "border-accent" : "border-line"} ${i === now ? "font-semibold" : "text-muted"}`}
          >
            <span className={i === now ? "whitespace-nowrap" : "max-sm:sr-only"}>
              {labels.stages[s]}
            </span>
          </li>
        ))}
      </ol>
    </div>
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
    <nav className="flex items-center justify-between gap-3 border-t pt-4">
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
