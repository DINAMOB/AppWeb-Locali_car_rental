import { getTranslations } from "next-intl/server";
import { LineIcon, type LineIconName } from "@/components/line-icon";

export type BarState =
  "OVERDUE" | "OUT" | "CONFIRMED" | "PENDING" | "COMPLETED" | "GARAGE" | "HOLD";

/**
 * One look per state, an icon with each colour (never the colour alone): late = red, out with a
 * customer = ink, confirmed = blue, waiting = amber outline (not confirmed yet, still blocks the
 * slot), garage = grey, out of service = red outline, finished = quiet.
 */
export const BAR: Record<BarState, { look: string; icon: LineIconName }> = {
  OVERDUE: { look: "bg-danger text-danger-foreground border-danger", icon: "alert" },
  OUT: { look: "bg-selected text-selected-foreground border-selected", icon: "car" },
  CONFIRMED: { look: "bg-info text-info-foreground border-info", icon: "check" },
  PENDING: { look: "bg-background text-warning border-warning", icon: "wait" },
  GARAGE: { look: "bg-canvas text-foreground border-field", icon: "wrench" },
  HOLD: { look: "bg-background text-danger border-danger", icon: "blocked" },
  COMPLETED: { look: "bg-surface text-muted border-line", icon: "tick" },
};

const ORDER: BarState[] = ["OVERDUE", "OUT", "CONFIRMED", "PENDING", "GARAGE", "HOLD", "COMPLETED"];

export async function Legend() {
  const t = await getTranslations("Planning");
  return (
    <ul
      aria-label={t("legend")}
      className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[0.9375rem]"
    >
      {ORDER.map((s) => (
        <li key={s} className="inline-flex items-center gap-2">
          <span
            className={`grid h-6 w-7 place-items-center rounded-[6px] border ${BAR[s].look}`}
            aria-hidden="true"
          >
            <LineIcon name={BAR[s].icon} className="size-4" />
          </span>
          {t(`state.${s}`)}
        </li>
      ))}
    </ul>
  );
}
