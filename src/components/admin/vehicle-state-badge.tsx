import { getTranslations } from "next-intl/server";
import { Tip } from "@/components/tip";
import type { VehicleState } from "@/lib/vehicle-state";

/** Same family as StatusBadge: the text always says the state, colour is only a cue. */
const STYLE: Record<VehicleState, string> = {
  rented: "bg-selected text-selected-foreground border-transparent",
  atGarage: "border-foreground border-dashed text-foreground",
  outOfService: "border-danger text-danger",
  hidden: "bg-surface text-muted border-transparent",
  available: "border-accent text-foreground",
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
