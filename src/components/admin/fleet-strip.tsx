import { getFormatter, getTranslations } from "next-intl/server";
import { LineIcon } from "@/components/line-icon";
import { Link } from "@/i18n/navigation";
import { getAdminAccess } from "@/server/auth";
import { getRentalDashboard } from "@/server/dashboard";
import { PANEL } from "./console-panel";

/** Above this many cars the marks would be too thin to count: a plain bar instead. */
const MAX_MARKS = 40;

/** One mark per car, `filled` of them in the state's colour. Decorative: the figure says it. */
function Marks({ count, filled, tone }: { count: number; filled: number; tone: string }) {
  if (count === 0) return <span aria-hidden="true" className="block h-3" />;
  if (count > MAX_MARKS) {
    return (
      <span aria-hidden="true" className="bg-line block h-3 overflow-hidden rounded-[3px]">
        <span
          className={`block h-full ${tone} bg-current`}
          style={{ width: `${(filled / count) * 100}%` }}
        />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`flex h-3 gap-[2px] ${tone}`}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={`max-w-2.5 min-w-0 flex-1 rounded-[2px] ${i < filled ? "bg-current" : "border-line border"}`}
        />
      ))}
    </span>
  );
}

/** Where the cars are right now: five figures on one strip, each opening the list it counts. */
export async function FleetStrip({ now }: { now: Date }) {
  const [t, format, { can }, d] = await Promise.all([
    getTranslations("Dashboard"),
    getFormatter(),
    getAdminAccess(),
    getRentalDashboard(now),
  ]);
  const { total, rented, available, atGarage, stopped } = d.fleet;
  const rate = format.number(total ? rented / total : 0, {
    style: "percent",
    maximumFractionDigits: 0,
  });
  const cells = [
    ["available", available, "text-success", t("available"), t("availableHint")],
    ["rented", rented, "text-info", t("rented"), t("rentedHint")],
    ["atGarage", atGarage, "text-warning", t("atGarage"), t("atGarageHint")],
    ["stopped", stopped, "text-danger", t("stopped"), t("stoppedShort")],
  ] as const;
  const outOf = t("occupancyNowHint", { rented, total });

  return (
    <section aria-labelledby="fleet-now" className={`${PANEL} overflow-hidden`}>
      <h2 id="fleet-now" className="sr-only">
        {t("fleetNow", { total })}
      </h2>
      <ul className="bg-line grid grid-cols-2 gap-px md:grid-cols-3 xl:grid-cols-5">
        {cells.map(([key, value, tone, label, hint]) => (
          <li
            key={key}
            className="bg-background hover:bg-surface relative p-3 transition-colors md:px-5 md:py-4"
          >
            <p className="flex items-center gap-3 font-medium md:justify-between md:gap-2">
              <span
                className={`min-w-7 text-2xl font-semibold tabular-nums md:hidden ${value > 0 ? tone : ""}`}
              >
                {value}
              </span>
              {can("FLEET") ? (
                <Link
                  href={`/admin/vehicles?state=${key}`}
                  className="text-[0.9375rem] after:absolute after:inset-0"
                >
                  {label}
                </Link>
              ) : (
                <span className="text-[0.9375rem]">{label}</span>
              )}
              {can("FLEET") && (
                <LineIcon name="chevronRight" className="text-muted size-4.5 max-md:hidden" />
              )}
            </p>
            <div className="max-md:hidden">
              <p className="mt-1 text-4xl leading-tight font-semibold tabular-nums">{value}</p>
              <div className="mt-2">
                <Marks count={value} filled={value} tone={tone} />
              </div>
              <p className="text-muted mt-2 text-sm">{hint}</p>
            </div>
          </li>
        ))}
        <li className="bg-background p-3 max-xl:col-span-2 md:px-5 md:py-4">
          <p className="flex items-center gap-3 text-[0.9375rem] font-medium">
            <span>
              {t("occupancyNow")} <span className="font-semibold md:hidden">{rate}</span>
            </span>
            <span className="min-w-0 flex-1 md:hidden">
              <Marks count={total} filled={rented} tone="text-info" />
            </span>
          </p>
          <div className="max-md:hidden">
            <p className="mt-1 text-4xl leading-tight font-semibold tabular-nums">{rate}</p>
            <div className="mt-2">
              <Marks count={total} filled={rented} tone="text-info" />
            </div>
            <p className="text-muted mt-2 text-sm">{outOf}</p>
          </div>
        </li>
      </ul>
    </section>
  );
}
