import type { getPlanning } from "@/server/planning";

/** A car of the planning, with why it must stay in (null: it may go out). */
export type PlanningRow = Awaited<ReturnType<typeof getPlanning>>[number] & {
  blocked: string | null;
};
type PlanningBooking = PlanningRow["bookings"][number];

const has = (b: PlanningBooking, kind: "PICKUP" | "RETURN") =>
  b.inspections.some((i) => i.kind === kind);

/** Handed over and not back yet: out with the customer. */
export const isOut = (b: PlanningBooking) =>
  (b.status === "CONFIRMED" || b.status === "PENDING") && has(b, "PICKUP") && !has(b, "RETURN");

export const isBack = (b: PlanningBooking) => b.status === "COMPLETED" || has(b, "RETURN");
