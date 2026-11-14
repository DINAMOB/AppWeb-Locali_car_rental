import type { BookingStatus } from "@/generated/prisma/enums";

/**
 * Same looks as the planning (vehicle-calendar.tsx): dashed orange = waiting, ink = confirmed.
 * The text always says the status: colour is never the only clue (docs/charte-graphique.md).
 */
const STYLE: Record<BookingStatus, string> = {
  PENDING: "border-accent border-dashed text-foreground",
  CONFIRMED: "bg-selected text-selected-foreground border-transparent",
  COMPLETED: "bg-surface text-muted border-transparent",
  CANCELLED: "border-danger text-danger",
};

/** Booking status as a small pill. `label` is the translated status (Account.status.*). */
export function StatusBadge({ status, label }: { status: BookingStatus; label: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STYLE[status]}`}
    >
      {label}
    </span>
  );
}
