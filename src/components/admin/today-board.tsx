import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { AgendaTask } from "@/lib/agenda";
import { getAdminAccess } from "@/server/auth";
import { Plate } from "./agenda-parts";
import { BookingPopup } from "./booking-popup";
import { PANEL } from "./console-panel";
import { lateLabel } from "./late-return";

type Movement = Exclude<AgendaTask, { kind: "appointment" }> & { kind: "departure" | "return" };
type Status = { tone: string; icon: LineIconName; text: string };

const isMovement = (task: AgendaTask): task is Movement =>
  task.kind === "departure" || task.kind === "return";

/**
 * The day's work on one screen. From md: departures and returns side by side, then the garage.
 * Phones: one list in the order of the day, the next car large with its button, what is done
 * folded at the end. A departure opens the booking file, at the step where it stands; a return
 * opens the rental's window (BookingPopup).
 */
export async function TodayBoard({ tasks, now }: { tasks: AgendaTask[]; now: Date }) {
  const [t, tKind, format, { can }] = await Promise.all([
    getTranslations("Agenda"),
    getTranslations("Appointments.kind"),
    getFormatter(),
    getAdminAccess(),
  ]);
  const time = (d: Date) => format.dateTime(d, { timeStyle: "short", hourCycle: "h23" });
  const moves = tasks.filter(isMovement);
  const garage = tasks.filter((x) => x.kind === "appointment");
  // The next one to deal with: the earliest not done, even if its hour has passed.
  const next = moves.find((m) => !m.done);

  const status = async (m: Movement): Promise<Status> => {
    if (m.done) {
      const at = m.kind === "departure" ? m.booking.pickedUpAt : m.booking.returnedAt;
      const key = m.kind === "departure" ? "keysGiven" : "givenBack";
      return {
        tone: "text-success",
        icon: "check",
        text: at ? t(`status.${key}`, { time: time(at) }) : t("done"),
      };
    }
    if (m.kind === "return") {
      if (m.booking.pickedUp && m.at < now)
        return { tone: "text-danger", icon: "alert", text: await lateLabel(m.at, now) };
      return { tone: "text-warning", icon: "wait", text: t("status.inspection") };
    }
    if (m.booking.unconfirmed)
      return { tone: "text-danger", icon: "alert", text: t("unconfirmed") };
    const step = m.booking.nextStep ?? "inspection";
    return step === "payment"
      ? { tone: "text-info", icon: "arrowRight", text: t("status.payment") }
      : { tone: "text-warning", icon: "wait", text: t(`status.${step}`) };
  };
  const withStatus = await Promise.all(moves.map(async (m) => ({ m, s: await status(m) })));

  const state = (s: Status) => (
    <span className={`inline-flex items-center gap-1.5 text-[0.9375rem] font-semibold ${s.tone}`}>
      <LineIcon name={s.icon} className="size-4.5" />
      {s.text}
    </span>
  );
  // Above the row's own link: the customer is one touch away until the car has moved.
  const call = (m: Movement) =>
    !m.done &&
    m.booking.customer.phone && (
      <a
        href={`tel:${m.booking.customer.phone.replace(/[^+\d]/g, "")}`}
        aria-label={t("callCustomer", { name: m.booking.customer.name })}
        className="rounded-control hover:bg-background relative z-10 grid size-11 shrink-0 place-items-center"
      >
        <LineIcon name="phone" className="size-5" />
      </a>
    );
  /** The car's name, stretched over its row: the whole row is the link. */
  const vehicleLink = (m: Movement) =>
    m.kind === "return" ? (
      <BookingPopup
        bookingId={m.booking.id}
        reference={m.booking.reference}
        vehicle={m.booking.vehicle}
        fleet={can("FLEET")}
        extendable={!m.done}
      />
    ) : (
      <Link
        href={`/admin/bookings/${m.booking.id}`}
        className="font-semibold after:absolute after:inset-0"
      >
        {m.booking.vehicle.brand} {m.booking.vehicle.model}
      </Link>
    );

  const column = (kind: Movement["kind"], title: string): ReactNode => {
    const rows = withStatus.filter((x) => x.m.kind === kind);
    return (
      <section aria-labelledby={`today-${kind}`} className={`${PANEL} overflow-hidden`}>
        <div className="flex items-baseline justify-between gap-3 border-b px-5 py-3.5">
          <h3 id={`today-${kind}`} className="text-lg font-semibold">
            {title}
          </h3>
          <span className="text-muted text-[0.9375rem] tabular-nums">
            {rows.length > 0 &&
              t("doneOf", { done: rows.filter((x) => x.m.done).length, total: rows.length })}
          </span>
        </div>
        {rows.length === 0 ? (
          <p className="text-muted px-5 py-5">{t("noneInColumn")}</p>
        ) : (
          <ul className="divide-y">
            {rows.map(({ m, s }) => (
              <li
                key={m.key}
                className={`hover:bg-surface relative grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 px-5 py-3 transition-colors ${m === next ? "bg-surface" : ""}`}
              >
                <span className="text-lg font-semibold tabular-nums">{time(m.at)}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {vehicleLink(m)}
                    <Plate>{m.booking.vehicle.plate}</Plate>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span className="text-muted text-[0.9375rem]">
                      {m.booking.customer.name},{" "}
                      <span className="font-mono">{m.booking.reference}</span>
                    </span>
                    {state(s)}
                  </p>
                </div>
                <span className="flex items-center gap-1">
                  {call(m)}
                  <LineIcon name="chevronRight" className="text-muted size-5" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };

  const kindWord = (m: Movement) => (
    <span className="flex items-center gap-1.5 font-medium">
      <LineIcon name={m.kind === "departure" ? "out" : "back"} className="size-4.5" />
      {t(`task.${m.kind}`)}
    </span>
  );
  const card = ({ m, s }: { m: Movement; s: Status }) => {
    const first = m === next;
    const button = first && m.kind === "departure";
    return (
      <li
        key={m.key}
        className={`bg-background rounded-card relative p-3.5 ${first ? "border-foreground border-2" : "border"}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2.5">
            <span className="text-xl font-semibold tabular-nums">{time(m.at)}</span>
            {kindWord(m)}
          </span>
          <Plate large>{m.booking.vehicle.plate}</Plate>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div>
              {vehicleLink(m)}, {m.booking.customer.name}
            </div>
            <p className="mt-1.5">{state(s)}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1">
            {call(m)}
            {!button && <LineIcon name="chevronRight" className="text-muted size-5" />}
          </span>
        </div>
        {button && (
          // The whole card is the link; the button shows it (one stop for the keyboard).
          <span aria-hidden="true" className={`${BUTTON_PRIMARY} mt-3 w-full`}>
            {t("continueDeparture")}
            <LineIcon name="arrowRight" className="size-5" />
          </span>
        )}
      </li>
    );
  };
  const open = withStatus.filter((x) => !x.m.done);
  const done = withStatus.filter((x) => x.m.done);

  return (
    <>
      <section aria-labelledby="today">
        <h2 id="today" className="mb-3 text-lg font-semibold md:sr-only">
          {t("movements")}
        </h2>
        <div className="grid items-start gap-5 max-md:hidden xl:grid-cols-2">
          {column("departure", t("columns.departures"))}
          {column("return", t("columns.returns"))}
        </div>
        <div className="space-y-2.5 md:hidden">
          {moves.length === 0 ? (
            <p className={`${PANEL} text-muted p-4`}>{t("nothingToday")}</p>
          ) : (
            <ul className="space-y-2.5">{open.map(card)}</ul>
          )}
          {done.length > 0 && (
            <details className={`${PANEL} group`}>
              <summary className="text-success flex min-h-13 cursor-pointer list-none items-center gap-2 px-4 font-semibold [&::-webkit-details-marker]:hidden">
                <LineIcon name="check" className="size-5" />
                <span className="flex-1">{t("alreadyDone", { count: done.length })}</span>
                <LineIcon
                  name="chevronDown"
                  className="text-foreground size-5 transition-transform group-open:rotate-180"
                />
              </summary>
              <ul className="space-y-2.5 border-t p-2.5">{done.map(card)}</ul>
            </details>
          )}
        </div>
      </section>
      {garage.length > 0 && (
        <section
          aria-labelledby="today-garage"
          className={`${PANEL} flex flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 sm:px-5`}
        >
          <h2 id="today-garage" className="text-lg font-semibold">
            {t("columns.appointments")}
          </h2>
          <ul className="contents">
            {garage.map((item) => {
              if (item.kind !== "appointment") return null;
              const { vehicle, kind } = item.appointment;
              return (
                <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link
                    // Without the fleet right the vehicle page is a 404: the planning shows it.
                    href={
                      can("FLEET")
                        ? `/admin/vehicles/${vehicle.id}?tab=calendar`
                        : "/admin/planning?view=garage"
                    }
                    className="hover:text-link inline-flex min-h-11 items-center font-semibold"
                  >
                    {vehicle.brand} {vehicle.model}
                  </Link>
                  <Plate>{vehicle.plate}</Plate>
                  <span className="text-muted">
                    {tKind(kind as never)}, {time(item.at)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
