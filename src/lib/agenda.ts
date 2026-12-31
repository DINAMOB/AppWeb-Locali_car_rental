// Staff to-do list: what happens today and in the coming days, built from bookings and
// appointments. Pure: the dashboard and tests. A task is done once its condition report exists.

import { agencyDateTime } from "./rental-search";

export type AgendaVehicle = { id: string; brand: string; model: string; plate: string };

/** In the order of the booking file: the condition report comes last. */
export type HandoverStep = "license" | "deposit" | "payment" | "inspection";

export type AgendaBooking = {
  id: string;
  reference: string;
  startAt: Date;
  /** Null: courtesy car lent without an end (SAV), no return task until it has one. */
  endAt: Date | null;
  pickedUp: boolean;
  returned: boolean;
  /**
   * Still PENDING (D32: every other booking is created CONFIRMED, deposit taken at the counter):
   * a booking without an account waiting for its link, or a courtesy car (SAV) waiting for its
   * purchase order.
   */
  unconfirmed: boolean;
  /** Not picked up yet: the first thing the handover still waits for (dashboard only). */
  nextStep?: HandoverStep;
  /** When the condition reports were made (dashboard only). */
  pickedUpAt?: Date | null;
  returnedAt?: Date | null;
  vehicle: AgendaVehicle;
  customer: { name: string; phone: string | null };
};

export type AgendaAppointment = {
  id: string;
  kind: string;
  startAt: Date;
  vehicle: AgendaVehicle;
};

export type AgendaTask =
  | {
      key: string;
      kind: "departure" | "return" | "lateDeparture" | "lateReturn";
      at: Date;
      done: boolean;
      booking: AgendaBooking;
    }
  | { key: string; kind: "appointment"; at: Date; done: false; appointment: AgendaAppointment };

export type Agenda = {
  late: AgendaTask[];
  today: AgendaTask[];
  upcoming: { day: string; tasks: AgendaTask[] }[];
};

/** "2026-11-05" + n days. */
const shiftDay = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

const byTime = (a: AgendaTask, b: AgendaTask) => a.at.getTime() - b.at.getTime();

function tasksOfDay(
  bookings: AgendaBooking[],
  appointments: AgendaAppointment[],
  start: Date,
  end: Date,
): AgendaTask[] {
  const within = (d: Date) => d >= start && d < end;
  return [
    ...bookings.flatMap((b): AgendaTask[] => [
      ...(within(b.startAt)
        ? [
            {
              key: `departure-${b.id}`,
              kind: "departure" as const,
              at: b.startAt,
              done: b.pickedUp,
              booking: b,
            },
          ]
        : []),
      ...(b.endAt && within(b.endAt)
        ? [
            {
              key: `return-${b.id}`,
              kind: "return" as const,
              at: b.endAt,
              done: b.returned,
              booking: b,
            },
          ]
        : []),
    ]),
    ...appointments
      .filter((a) => within(a.startAt))
      .map((a): AgendaTask => ({
        key: `appointment-${a.id}`,
        kind: "appointment",
        at: a.startAt,
        done: false,
        appointment: a,
      })),
  ].sort(byTime);
}

/** `today`: calendar day at the agency, YYYY-MM-DD. `days`: upcoming days listed after today. */
export function buildAgenda(
  bookings: AgendaBooking[],
  appointments: AgendaAppointment[],
  today: string,
  days: number,
): Agenda {
  const dayStart = (day: string) => agencyDateTime(day, "00:00")!;
  const startOfToday = dayStart(today);
  const late = bookings
    .flatMap((b): AgendaTask[] => {
      if (!b.pickedUp && b.startAt < startOfToday) {
        return [
          {
            key: `late-departure-${b.id}`,
            kind: "lateDeparture",
            at: b.startAt,
            done: false,
            booking: b,
          },
        ];
      }
      if (b.pickedUp && !b.returned && b.endAt && b.endAt < startOfToday) {
        return [
          {
            key: `late-return-${b.id}`,
            kind: "lateReturn",
            at: b.endAt,
            done: false,
            booking: b,
          },
        ];
      }
      return [];
    })
    .sort(byTime);

  const upcoming = Array.from({ length: days }, (_, i) => shiftDay(today, i + 1)).map((day) => ({
    day,
    tasks: tasksOfDay(bookings, appointments, dayStart(day), dayStart(shiftDay(day, 1))),
  }));
  return {
    late,
    today: tasksOfDay(bookings, appointments, startOfToday, dayStart(shiftDay(today, 1))),
    upcoming: upcoming.filter((d) => d.tasks.length > 0),
  };
}

/**
 * Cars that should be back, worst first: since before today, then today past their hour. Only
 * cars that did go out: a rental nobody collected has no car to wait for.
 */
export function overdueReturns(agenda: Agenda, now: Date): AgendaTask[] {
  return [
    ...agenda.late.filter((i) => i.kind === "lateReturn"),
    ...agenda.today.flatMap((i): AgendaTask[] =>
      i.kind === "return" && !i.done && i.booking.pickedUp && i.at < now
        ? [{ ...i, kind: "lateReturn" }]
        : [],
    ),
  ];
}

/** Hours shown on the dashboard's day ruler (agency time): the counter's working day. */
export const RULER_HOURS = { from: 7, to: 20 } as const;

/**
 * Where an instant sits on the day ruler of `day` (YYYY-MM-DD at the agency), from 0 to 1.
 * Clamped to the ruler: an early departure shows at its left edge, not off the bar.
 */
export function rulerPosition(at: Date, day: string): number {
  const start = agencyDateTime(day, "00:00")!.getTime();
  const hours = (at.getTime() - start) / 3_600_000;
  const span = RULER_HOURS.to - RULER_HOURS.from;
  return Math.min(1, Math.max(0, (hours - RULER_HOURS.from) / span));
}
