import { LineIcon } from "@/components/line-icon";
import { Tip } from "@/components/tip";

/**
 * What is wrong with a vehicle or a booking, in a few words. The words carry the meaning, the
 * icon and colour only rank it: danger = blocks or overdue, soon = to plan, ok = nothing to do.
 */
const TONE = {
  danger: { look: "text-danger", icon: "alert" },
  soon: { look: "text-warning", icon: "wait" },
  ok: { look: "text-muted", icon: "check" },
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
  const { look, icon } = TONE[tone];
  const pill = (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${look}`}>
      <LineIcon name={icon} className="size-4.5" />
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
