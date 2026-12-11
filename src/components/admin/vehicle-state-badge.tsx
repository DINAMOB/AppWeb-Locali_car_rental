import { getTranslations } from "next-intl/server";
import { Tip } from "@/components/tip";
import type { VehicleState } from "@/lib/vehicle-state";

/**
 * Same family as StatusBadge, D42 codes: green = free or out (filled when out), blue = waiting
 * after a return, amber = away or unavailable (dashed while at a garage or the inspection),
 * red = out of order, grey = hidden. The text always says the state, colour is only a cue.
 */
const STYLE: Record<VehicleState, string> = {
  available: "border-success text-success bg-success/10",
  rented: "bg-success text-success-foreground border-transparent",
  waiting: "border-info text-info bg-info/10",
  garage: "border-warning border-dashed text-warning bg-warning/10",
  technicalInspection: "border-warning border-dashed text-warning bg-warning/10",
  unavailable: "border-warning text-warning bg-warning/10",
  outOfOrder: "border-danger text-danger bg-danger/10",
  hidden: "bg-surface text-muted border-transparent",
};

/** `label`: translated state (Admin.vehicleState.*); `detail`: e.g. the expected return. */
export async function VehicleStateBadge({
  state,
  label,
  detail,
}: {
  state: VehicleState;
  label: string;
  detail?: string;
}) {
  const t = await getTranslations("Hints.vehicleState");
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <Tip text={t(state)} focusable align="start">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STYLE[state]}`}
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {label}
        </span>
      </Tip>
      {detail && <span className="text-muted text-xs whitespace-nowrap">{detail}</span>}
    </span>
  );
}
