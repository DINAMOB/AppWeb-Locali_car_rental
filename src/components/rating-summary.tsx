import { useFormatter, useTranslations } from "next-intl";
import { StarIcon } from "@/components/star-icon";
import { MAX_STARS } from "@/lib/rating";
import type { RatingSummary } from "@/server/ratings";

/**
 * Average rating: 5 stars filled up to the average (4.3 = four and a third), the number
 * and the count. Read by screen readers as one sentence. Nothing when there is no rating,
 * unless `showEmpty` (vehicle page).
 */
export function RatingSummaryView({
  summary,
  showEmpty = false,
}: {
  summary: RatingSummary | undefined;
  showEmpty?: boolean;
}) {
  const t = useTranslations("Cars.rating");
  const format = useFormatter();
  if (!summary) return showEmpty ? <p className="text-sm">{t("none")}</p> : null;

  const average = format.number(summary.average, { maximumFractionDigits: 1 });
  const stars = Array.from({ length: MAX_STARS }, (_, i) => (
    <StarIcon key={i} filled className="size-4 shrink-0" />
  ));
  const empty = Array.from({ length: MAX_STARS }, (_, i) => (
    <StarIcon key={i} filled={false} className="size-4 shrink-0" />
  ));

  return (
    <p
      role="img"
      aria-label={t("label", { average, count: summary.count })}
      className="flex items-center gap-2 text-sm"
    >
      {/* Outline stars, with filled stars on top clipped to the average. */}
      <span className="text-accent relative inline-flex">
        {empty}
        <span
          className="absolute inset-y-0 left-0 inline-flex overflow-hidden"
          style={{ width: `${(summary.average / MAX_STARS) * 100}%` }}
        >
          {stars}
        </span>
      </span>
      <span aria-hidden="true">
        <span className="font-semibold">{average}</span> ({summary.count})
      </span>
    </p>
  );
}
