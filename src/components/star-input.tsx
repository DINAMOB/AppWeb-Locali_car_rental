"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { rateBookingAction, type RateState } from "@/app/[locale]/account/bookings/actions";
import { StarIcon } from "@/components/star-icon";
import { MAX_STARS } from "@/lib/rating";

/**
 * Five star buttons: one click saves the rating (it can be changed later).
 * Each star is a submit button of a Server Action form, so it also works without JS.
 */
export function StarInput({ bookingId, current }: { bookingId: string; current: number | null }) {
  const t = useTranslations("Account.rating");
  const [state, formAction, pending] = useActionState<RateState, FormData>(
    rateBookingAction.bind(null, bookingId),
    {},
  );
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? current ?? 0;

  return (
    <form action={formAction} className="space-y-1">
      <p className="text-sm font-semibold">{t(current ? "yours" : "prompt")}</p>
      <div className="flex" onMouseLeave={() => setHover(null)}>
        {Array.from({ length: MAX_STARS }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="submit"
            name="stars"
            value={n}
            disabled={pending}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(null)}
            aria-label={t("give", { n })}
            aria-pressed={current === n}
            className="text-selected focus-visible:ring-accent flex size-11 items-center justify-center rounded focus-visible:ring-4 focus-visible:outline-none disabled:cursor-wait"
          >
            <StarIcon filled={n <= shown} className="size-7" />
          </button>
        ))}
      </div>
      <p aria-live="polite" className="text-sm">
        {state.error ? (
          <span className="text-danger">{t("notRateable")}</span>
        ) : state.saved ? (
          t("thanks")
        ) : null}
      </p>
    </form>
  );
}
