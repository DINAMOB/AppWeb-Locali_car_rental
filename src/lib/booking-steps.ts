// The steps of a booking as its customer follows them (D84): booking, contract, payment, pick-up,
// return. What is done, what is happening now, what comes next. Pure: the page and the tests.
import type { BookingPhase } from "./booking-status";

export type CustomerStepKey = "booking" | "contract" | "payment" | "pickup" | "return";
/** Text shown under the step (BookingProgress.detail.*). */
export type CustomerStepDetail =
  | "bookingDone"
  | "bookingNight"
  | "bookingPartner"
  | "bookingLink"
  | "contractDone"
  | "contractAgency"
  | "contractToSign"
  | "paymentDone"
  | "paymentAtPickup"
  | "pickupDone"
  | "pickupOn"
  | "pickupMissed"
  | "returnDone"
  | "returnOn"
  | "returnOpen"
  | "returnLate";
export type CustomerStep = {
  key: CustomerStepKey;
  state: "done" | "current" | "todo";
  detail: CustomerStepDetail;
};

export function customerSteps(b: {
  phase: BookingPhase;
  /** Stored status still PENDING: night approval, order form or link awaited. */
  pending: boolean;
  needsApproval: boolean;
  /** Courtesy car (SAV): its customer has the contract only, never a payment step (D76). */
  billedToPartner: boolean;
  openEnd: boolean;
  /** Null: no contract to follow (made before contracts were archived). */
  contract: { canSign: boolean; customer: boolean; agency: boolean } | null;
  paid: boolean;
  pickedUp: boolean;
  returned: boolean;
}): CustomerStep[] {
  if (b.phase === "cancelled") return [];
  const over = b.phase === "completed";
  const steps: { key: CustomerStepKey; done: boolean; detail: CustomerStepDetail }[] = [
    {
      key: "booking",
      done: !b.pending,
      detail: !b.pending
        ? "bookingDone"
        : b.billedToPartner
          ? "bookingPartner"
          : b.needsApproval
            ? "bookingNight"
            : "bookingLink",
    },
  ];
  // Never signed on the site and too late to (signed on paper): nothing to follow.
  if (b.contract && (b.contract.canSign || (b.contract.customer && b.contract.agency))) {
    const { customer, agency } = b.contract;
    steps.push({
      key: "contract",
      done: customer && agency,
      detail: !customer ? "contractToSign" : agency ? "contractDone" : "contractAgency",
    });
  }
  if (!b.billedToPartner && (b.paid || !over)) {
    steps.push({
      key: "payment",
      done: b.paid,
      detail: b.paid ? "paymentDone" : "paymentAtPickup",
    });
  }
  steps.push(
    {
      key: "pickup",
      done: b.pickedUp || over,
      detail:
        b.pickedUp || over ? "pickupDone" : b.phase === "noShow" ? "pickupMissed" : "pickupOn",
    },
    {
      key: "return",
      done: b.returned || over,
      detail:
        b.returned || over
          ? "returnDone"
          : b.openEnd
            ? "returnOpen"
            : b.phase === "overdue"
              ? "returnLate"
              : "returnOn",
    },
  );
  const current = steps.findIndex((s) => !s.done);
  return steps.map(({ key, done, detail }, i) => ({
    key,
    detail,
    state: done ? "done" : i === current ? "current" : "todo",
  }));
}
