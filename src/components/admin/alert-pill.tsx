import { Tip } from "@/components/tip";
/**
 * A small coloured pill saying what is wrong with a vehicle. The words carry the meaning, the
 * colour only ranks it: danger = blocks or overdue, soon = to plan, ok = nothing to do.
 */
const TONE = {
  danger: "border-danger text-danger",
  soon: "border-accent text-foreground",
  ok: "border-line text-muted",
} as const;

export type PillTone = keyof typeof TONE;

export function AlertPill({
  tone,
  children,
  hint,
}: {
  tone: PillTone;
  children: React.ReactNode;
  /** What the pill means or what to do about it, shown on hover and keyboard focus. */
  hint?: string;
}) {
  const pill = (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[tone]}`}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
  return hint ? (
    <Tip text={hint} focusable align="start">
      {pill}
    </Tip>
  ) : (
    pill
  );
}
