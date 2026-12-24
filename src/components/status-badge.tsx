import { getTranslations } from "next-intl/server";
import { LineIcon, type LineIconName } from "./line-icon";
import { Tip } from "./tip";
import type { BookingStatus } from "@/generated/prisma/enums";
import type { BookingPhase } from "@/lib/booking-status";

/**
 * An icon, the status in words and a colour, the same codes as the planning (bar.tsx): amber =
 * waiting, blue = confirmed, ink = out, red = late. The text always says the status: colour is
 * never the only clue (docs/charte-graphique.md).
 */
type Look = { look: string; icon: LineIconName };

const STYLE: Record<BookingStatus, Look> = {
  PENDING: { look: "text-warning", icon: "wait" },
  CONFIRMED: { look: "text-info", icon: "check" },
  COMPLETED: { look: "text-muted", icon: "tick" },
  CANCELLED: { look: "text-danger", icon: "blocked" },
};

const PHASE_STYLE: Record<BookingPhase, Look> = {
  pending: { look: "text-warning", icon: "wait" },
  upcoming: { look: "text-info", icon: "check" },
  pickupToday: { look: "text-info", icon: "out" },
  ongoing: { look: "text-foreground", icon: "car" },
  returnToday: { look: "text-foreground", icon: "back" },
  overdue: { look: "text-danger", icon: "alert" },
  noShow: { look: "text-danger", icon: "alert" },
  completed: { look: "text-muted", icon: "tick" },
  cancelled: { look: "text-muted", icon: "blocked" },
};

function State({ look, icon, label }: Look & { label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[0.9375rem] font-semibold whitespace-nowrap ${look}`}
    >
      <LineIcon name={icon} className="size-5" />
      {label}
    </span>
  );
}

/** Booking status. `label` is the translated status (Account.status.*). */
export function StatusBadge({ status, label }: { status: BookingStatus; label: string }) {
  return <State {...STYLE[status]} label={label} />;
}

/**
 * What is going on with a booking (bookingPhase: to come, today, out, late…), the same on every
 * list and page, staff and customer side. `label`: translated (BookingPhase.*).
 */
export async function PhaseBadge({ phase, label }: { phase: BookingPhase; label: string }) {
  const t = await getTranslations("Hints.phase");
  return (
    <Tip text={t(phase)}>
      <State {...PHASE_STYLE[phase]} label={label} />
    </Tip>
  );
}
