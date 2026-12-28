/**
 * Steps of an agency booking (D70, owner request 2026-12-28): one per screen, each opened by the
 * one before, so none is skipped. The summary belongs to the third stage staff reads at the top:
 * the last two, condition report and contract, are done on the booking file.
 */
export const STEP_PARAM = "step";
export type StepNumber = 1 | 2 | 3 | 4;

export const STAGES = ["client", "license", "vehicle", "inspection", "contract"] as const;

/** The stage (from 0) a step stands in. */
export const stageOf = (step: StepNumber) => Math.min(step, 3) - 1;

/** The furthest step whose previous ones are all filled in. */
export function lastStepOpen(done: {
  identity: boolean;
  license: boolean;
  rental: boolean;
}): StepNumber {
  if (!done.identity) return 1;
  if (!done.license) return 2;
  return done.rental ? 4 : 3;
}

/** The step to show: the one asked for when it is open, else the furthest. */
export function shownStep(asked: string | undefined, last: StepNumber): StepNumber {
  const n = Number(asked);
  return n === 1 || n === 2 || n === 3 || n === 4 ? (Math.min(n, last) as StepNumber) : last;
}
