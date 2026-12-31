import { getTranslations } from "next-intl/server";
import type { ComponentProps } from "react";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { Tip } from "@/components/tip";
import { Link } from "@/i18n/navigation";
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

/** Colour of the detail: nothing pressing, soon, overdue. The words say it too. */
const DETAIL_TONE = {
  muted: "text-muted",
  warning: "text-warning font-medium",
  danger: "text-danger font-medium",
} as const;

/**
 * `label`: translated state (Admin.vehicleState.*); `detail`: e.g. the expected return.
 * `detailHref`: where the detail leads, the rental under way (owner request 2026-12-31).
 * `change`: the badge opens the state dialog (VehicleHoldForm) instead of a tooltip.
 */
export async function VehicleStateBadge({
  state,
  label,
  detail,
  detailHref,
  detailTone = "muted",
  change,
}: {
  state: VehicleState;
  label: string;
  detail?: string;
  detailHref?: string;
  detailTone?: keyof typeof DETAIL_TONE;
  change?: Omit<ComponentProps<typeof VehicleHoldForm>, "trigger" | "triggerLabel">;
}) {
  const [t, ta] = await Promise.all([
    getTranslations("Hints.vehicleState"),
    getTranslations("Admin.vehicleHold"),
  ]);
  const detailLook = `text-sm ${DETAIL_TONE[detailTone]}`;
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
      {/* The return of the rental under way: its colour says how pressing it is (D83). */}
      {detail &&
        (detailHref ? (
          <Link
            href={detailHref}
            className={`${detailLook} inline-flex min-h-11 items-center underline underline-offset-2 sm:min-h-8`}
          >
            {detail}
          </Link>
        ) : (
          <span className={detailLook}>{detail}</span>
        ))}
    </span>
  );
}
