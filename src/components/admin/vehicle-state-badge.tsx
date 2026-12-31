import { getTranslations } from "next-intl/server";
import type { ComponentProps } from "react";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { Tip } from "@/components/tip";
import { VehicleHoldForm } from "@/components/admin/vehicle-hold-form";
import type { VehicleState } from "@/lib/vehicle-state";

/**
 * An icon, the state in words and a colour (D42), the same codes as the planning: green = free,
 * blue = out, amber = waiting or away, red = out of order, grey = hidden from the site.
 */
const STYLE: Record<VehicleState, { look: string; icon: LineIconName }> = {
  available: { look: "text-success", icon: "check" },
  rented: { look: "text-info", icon: "car" },
  waiting: { look: "text-warning", icon: "wait" },
  garage: { look: "text-warning", icon: "wrench" },
  technicalInspection: { look: "text-warning", icon: "wrench" },
  unavailable: { look: "text-warning", icon: "blocked" },
  outOfOrder: { look: "text-danger", icon: "blocked" },
  hidden: { look: "text-muted", icon: "lock" },
};

/**
 * `label`: translated state (Admin.vehicleState.*); `detail`: e.g. the expected return.
 * `change`: the badge opens the state dialog (VehicleHoldForm) instead of a tooltip.
 */
export async function VehicleStateBadge({
  state,
  label,
  detail,
  change,
}: {
  state: VehicleState;
  label: string;
  detail?: string;
  change?: Omit<ComponentProps<typeof VehicleHoldForm>, "trigger" | "triggerLabel">;
}) {
  const [t, ta] = await Promise.all([
    getTranslations("Hints.vehicleState"),
    getTranslations("Admin.vehicleHold"),
  ]);
  const pill = (
    <span
      className={`inline-flex items-center gap-2 text-[0.9375rem] font-semibold whitespace-nowrap ${STYLE[state].look} ${change ? "min-h-8 cursor-pointer hover:underline" : ""}`}
    >
      <LineIcon name={STYLE[state].icon} className="size-5" />
      {label}
      {change && <LineIcon name="chevronDown" className="size-4" />}
    </span>
  );
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      {change ? (
        <VehicleHoldForm {...change} trigger={pill} triggerLabel={ta("change", { state: label })} />
      ) : (
        <Tip text={t(state)} focusable align="start">
          {pill}
        </Tip>
      )}
      {/* The return date of the rental under way, in red (owner request 2026-12-31). */}
      {detail && (
        <span
          className={`text-sm ${state === "rented" ? "text-danger font-medium" : "text-muted"}`}
        >
          {detail}
        </span>
      )}
    </span>
  );
}
