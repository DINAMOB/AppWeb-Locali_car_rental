import { describe, expect, it } from "vitest";
import { lastStepOpen, shownStep, stageOf } from "./agency-steps";

describe("agency booking steps", () => {
  it("opens a step only once the ones before are filled in", () => {
    expect(lastStepOpen({ identity: false, license: true, rental: true })).toBe(1);
    expect(lastStepOpen({ identity: true, license: false, rental: true })).toBe(2);
    expect(lastStepOpen({ identity: true, license: true, rental: false })).toBe(3);
    expect(lastStepOpen({ identity: true, license: true, rental: true })).toBe(4);
  });
  it("goes back on request, never ahead", () => {
    expect(shownStep("1", 3)).toBe(1);
    expect(shownStep("4", 2)).toBe(2);
    expect(shownStep(undefined, 3)).toBe(3);
    expect(shownStep("9", 3)).toBe(3);
  });
  it("counts the summary in the vehicle stage", () => {
    expect([1, 2, 3, 4].map((n) => stageOf(n as 1))).toEqual([0, 1, 2, 2]);
  });
});
