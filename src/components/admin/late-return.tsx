import { getFormatter, getTranslations } from "next-intl/server";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_SECONDARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { AgendaBooking } from "@/lib/agenda";
import { inspectionHref } from "@/lib/fleet-care";
import { lateParts } from "@/lib/late";
import { Plate } from "./agenda-parts";

/** "Return 15 h late": the words of a late car, the same on every screen. */
export async function lateLabel(dueAt: Date, now: Date): Promise<string> {
  const t = await getTranslations("Late");
  const { unit, count } = lateParts(dueAt, now);
  return t(unit, { count });
}

/** A car not back in time: said first, with the two things to do, call and record the return. */
export async function LateReturn({
  booking,
  dueAt,
  now,
}: {
  booking: Pick<AgendaBooking, "id" | "reference" | "vehicle" | "customer">;
  dueAt: Date;
  now: Date;
}) {
  const [t, format, label] = await Promise.all([
    getTranslations("Late"),
    getFormatter(),
    lateLabel(dueAt, now),
  ]);
  return (
    <article
      role="alert"
      className="border-danger bg-background rounded-card shadow-card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-2 p-4 sm:px-5"
    >
      <div className="min-w-0">
        <p className="text-danger flex items-center gap-2 text-[1.0625rem] font-semibold">
          <LineIcon name="alert" />
          {label}
        </p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[1.0625rem] font-semibold">
          {booking.vehicle.brand} {booking.vehicle.model}
          <Plate>{booking.vehicle.plate}</Plate>
        </p>
        <p className="text-muted mt-1 text-[0.9375rem]">
          {t("expected", {
            name: booking.customer.name,
            date: format.dateTime(dueAt, {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
            }),
          })}{" "}
          <span className="font-mono whitespace-nowrap">{booking.reference}</span>
        </p>
      </div>
      <div className="flex gap-2.5 max-sm:w-full [&>*]:max-sm:flex-1 [&>*]:max-sm:px-2">
        {booking.customer.phone && (
          <a
            href={`tel:${booking.customer.phone.replace(/[^+\d]/g, "")}`}
            className={BUTTON_SECONDARY}
          >
            <LineIcon name="phone" className="size-5" />
            {t("call")}
          </a>
        )}
        <Link href={inspectionHref(booking.id, "RETURN")} className={BUTTON_SECONDARY}>
          <LineIcon name="key" className="size-5" />
          {t("record")}
        </Link>
      </div>
    </article>
  );
}
