import { getTranslations } from "next-intl/server";
import { Tip } from "./tip";
import type { BookingStatus } from "@/generated/prisma/enums";
import type { BookingPhase } from "@/lib/booking-status";

/**
 * Same codes as the planning (vehicle-calendar.tsx): dashed amber = waiting, blue = confirmed,
 * green = out, red = late.
 * The text always says the status: colour is never the only clue (docs/charte-graphique.md).
 */
const STYLE: Record<BookingStatus, string> = {
  PENDING: "border-warning border-dashed text-warning bg-warning/10",
  CONFIRMED: "border-info text-info bg-info/10",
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

const PHASE_STYLE: Record<BookingPhase, string> = {
  pending: "border-warning border-dashed text-warning bg-warning/10",
  upcoming: "border-info text-info",
  pickupToday: "border-info text-info bg-info/10 font-semibold",
  ongoing: "border-success text-success bg-success/10",
  returnToday: "border-success text-success bg-success/10 font-semibold",
  overdue: "border-danger text-danger bg-danger/10 font-semibold",
  noShow: "border-danger text-danger",
  completed: "bg-surface text-muted border-transparent",
  cancelled: "border-line text-muted line-through",
};

/**
 * What is going on with a booking (bookingPhase: to come, today, out, late…), one pill used on
 * every list and page, staff and customer side. `label`: translated (BookingPhase.*).
 */
export async function PhaseBadge({ phase, label }: { phase: BookingPhase; label: string }) {
  const t = await getTranslations("Hints.phase");
  return (
    <Tip text={t(phase)}>
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${PHASE_STYLE[phase]}`}
      >
        {label}
      </span>
    </Tip>
  );
}
