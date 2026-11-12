import type { ReactNode } from "react";
import { LABEL } from "./ui";

/**
 * Section opening: ink rule, orange label, title, optional intro. `compact` for a results
 * page, where the title announces rather than makes a ceremony (the list must start above
 * the fold).
 */
export function SectionHead({
  label,
  title,
  intro,
  as: Heading = "h2",
  compact = false,
  ruled = true,
}: {
  label: string;
  title: ReactNode;
  intro?: ReactNode;
  as?: "h1" | "h2";
  compact?: boolean;
  /** false when the parent draws the rule (title with controls beside it). */
  ruled?: boolean;
}) {
  return (
    <div className={ruled ? "border-foreground border-t pt-4" : undefined}>
      <p className={`${LABEL} text-link ${compact ? "mb-3" : "mb-5"}`}>{label}</p>
      <Heading
        className={
          compact
            ? "max-w-[34ch] text-[clamp(1.5rem,1.2rem+1vw,2rem)]"
            : "max-w-[24ch] text-[clamp(2rem,1.4rem+2.6vw,3.375rem)] leading-[1.1]"
        }
      >
        {title}
      </Heading>
      {intro && (
        <p className="text-muted mt-4 max-w-[46ch] text-lg leading-snug sm:text-xl">{intro}</p>
      )}
    </div>
  );
}
