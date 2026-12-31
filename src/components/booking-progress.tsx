import { getFormatter, getTranslations } from "next-intl/server";
import { LineIcon } from "@/components/line-icon";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { BookingPhase } from "@/lib/booking-status";
import type { CustomerStep, CustomerStepKey } from "@/lib/booking-steps";
import { formatDateTime } from "@/lib/date-format";
import { RENTAL_POLICY } from "@/lib/rental-policy";

/** `sent`: when the email of this step left; `href`: where the customer does or reads it. */
export type StepExtra = { sent?: Date; href?: string };

/**
 * Where the booking stands and what to do next, for its customer (owner request 2026-12-31, D84).
 * An email is only announced when it did leave (EmailLog). The words say each state, not the colour.
 */
export async function BookingProgress({
  phase,
  steps,
  email,
  startAt,
  endAt,
  extra,
}: {
  phase: BookingPhase;
  steps: CustomerStep[];
  email: string;
  startAt: Date;
  endAt: Date | null;
  extra: Partial<Record<CustomerStepKey, StepExtra>>;
}) {
  const [t, format] = await Promise.all([getTranslations("BookingProgress"), getFormatter()]);
  const values = {
    start: formatDateTime(format, startAt),
    end: endAt ? formatDateTime(format, endAt) : "",
    from: RENTAL_POLICY.nightStartHour,
    to: RENTAL_POLICY.nightEndHour,
  };
  return (
    <section
      aria-labelledby="progress"
      className="bg-background rounded-card shadow-card space-y-4 border p-5 sm:p-6"
    >
      <h2 id="progress" className={SECTION_TITLE}>
        {t(`status.${phase}`)}
      </h2>
      {phase === "cancelled" && <p>{t("cancelledText")}</p>}
      {steps.length > 0 && (
        <ol className="space-y-4">
          {steps.map((s) => {
            const { sent, href } = extra[s.key] ?? {};
            const mail =
              sent &&
              (s.detail === "contractToSign"
                ? "contractToSign"
                : s.detail === "contractDone"
                  ? "contractDone"
                  : s.key === "payment"
                    ? "invoice"
                    : s.key === "booking"
                      ? "summary"
                      : null);
            return (
              <li
                key={s.key}
                aria-current={s.state === "current" ? "step" : undefined}
                className="flex gap-3"
              >
                <LineIcon
                  name={
                    s.state === "done" ? "check" : s.state === "current" ? "arrowRight" : "wait"
                  }
                  className={`mt-0.5 size-5 shrink-0 ${s.state === "done" ? "text-success" : s.state === "current" ? "text-link" : "text-muted"}`}
                />
                <div className="min-w-0 space-y-0.5">
                  <p className={s.state === "todo" ? "text-muted" : "font-semibold"}>
                    {t(`step.${s.key}`)}{" "}
                    <span
                      className={`text-sm font-medium ${s.state === "done" ? "text-success" : s.state === "current" ? "text-link" : ""}`}
                    >
                      · {t(`state.${s.state}`)}
                    </span>
                  </p>
                  <p className={`text-sm ${s.state === "current" ? "" : "text-muted"}`}>
                    {t(`detail.${s.detail}`, values)}
                  </p>
                  {mail && (
                    <p className="flex items-start gap-1.5 text-sm">
                      <LineIcon name="mail" className="text-muted mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0 break-words">
                        {t(`mail.${mail}`, { email, date: formatDateTime(format, sent!) })}
                      </span>
                    </p>
                  )}
                  {href && (
                    <Link href={href} className={`${ACTION_LINK} text-sm`}>
                      {t(
                        `link.${s.key === "payment" ? "invoice" : s.detail === "contractToSign" ? "sign" : "contract"}`,
                      )}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
