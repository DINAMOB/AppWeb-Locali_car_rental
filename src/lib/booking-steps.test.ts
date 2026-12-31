import { describe, expect, it } from "vitest";
import { customerSteps } from "./booking-steps";

const base = {
  phase: "upcoming" as const,
  pending: false,
  needsApproval: false,
  billedToPartner: false,
  openEnd: false,
  contract: { canSign: true, customer: false, agency: true },
  paid: false,
  pickedUp: false,
  returned: false,
};
const read = (b: Partial<Parameters<typeof customerSteps>[0]>) =>
  customerSteps({ ...base, ...b }).map((s) => `${s.state} ${s.detail}`);

describe("customerSteps", () => {
  it("asks for the signature first, then the payment and the pick-up", () => {
    expect(read({})).toEqual([
      "done bookingDone",
      "current contractToSign",
      "todo paymentAtPickup",
      "todo pickupOn",
      "todo returnOn",
    ]);
  });

  it("says what a pending booking waits for", () => {
    const pending = { phase: "pending" as const, pending: true };
    expect(read({ ...pending, needsApproval: true })[0]).toBe("current bookingNight");
    expect(read({ ...pending, billedToPartner: true })[0]).toBe("current bookingPartner");
    expect(read(pending)[0]).toBe("current bookingLink");
  });

  it("never speaks of a payment to the customer of a courtesy car", () => {
    const signed = { canSign: true, customer: true, agency: true };
    expect(
      read({ billedToPartner: true, openEnd: true, contract: signed, pickedUp: true }),
    ).toEqual(["done bookingDone", "done contractDone", "done pickupDone", "current returnOpen"]);
  });

  it("points out a missed pick-up and a late return", () => {
    const signed = { canSign: true, customer: true, agency: true };
    expect(read({ phase: "noShow", contract: signed, paid: true })).toContain(
      "current pickupMissed",
    );
    expect(read({ phase: "overdue", contract: signed, paid: true, pickedUp: true })).toContain(
      "current returnLate",
    );
  });

  it("has everything done once over, without a contract nobody signed here", () => {
    const over = {
      phase: "completed" as const,
      pickedUp: true,
      returned: true,
      paid: true,
      contract: { canSign: false, customer: false, agency: false },
    };
    expect(read(over)).toEqual([
      "done bookingDone",
      "done paymentDone",
      "done pickupDone",
      "done returnDone",
    ]);
  });

  it("has no step once cancelled", () => {
    expect(read({ phase: "cancelled" })).toEqual([]);
  });
});
