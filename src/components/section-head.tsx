import type { ReactNode } from "react";
import { EYEBROW } from "./ui";

/**
 * Section opening (DESIGN.md, "Plein phare"): small label, title in heavy condensed capitals,
 * optional intro. `compact` for a results page, where the title announces rather than makes a
 * ceremony (the list must start above the fold).
 */
export function SectionHead({
  label,
  title,
  intro,
  as: Heading = "h2",
  compact = false,
  ruled = true,
}: {
  label?: string;
  title: ReactNode;
  intro?: ReactNode;
  as?: "h1" | "h2";
  compact?: boolean;
  /** false when the parent lays the title out with controls beside it. */
  ruled?: boolean;
}) {
  return (
    <div className={ruled ? "border-t pt-6" : undefined}>
      {label && <p className={`${EYEBROW} text-muted ${compact ? "mb-2" : "mb-3"}`}>{label}</p>}
      <Heading
        className={
          compact
            ? "font-display max-w-[34ch] text-[clamp(2rem,1.4rem+1.8vw,3rem)]"
            : "font-display max-w-[22ch] text-[clamp(2.5rem,1.5rem+3.4vw,4.5rem)]"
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
