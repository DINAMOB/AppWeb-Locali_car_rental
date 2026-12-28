"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LineIcon } from "@/components/line-icon";
import { PANEL } from "./console-panel";
import { onHashTarget } from "./open-on-hash";

export type StepTab = {
  key: string;
  /** Mark for links (#license) and guided tours. */
  id: string;
  /** One or two words, beside its number. */
  short: string;
  title: string;
  done: boolean;
  detail?: ReactNode;
  body?: ReactNode;
};

/**
 * The steps of a booking file, one on screen at a time like a new booking (D71): the numbers on
 * top say what is done and open any step. A step finished brings the next one.
 */
export function StepTabs({
  steps,
  next,
  labels,
}: {
  steps: StepTab[];
  next: number;
  labels: { title: string; done: string; todo: string; count: string };
}) {
  const [shown, setShown] = useState(next);
  const nextKey = steps[next]?.key;
  const [known, setKnown] = useState(nextKey);
  if (known !== nextKey) {
    setKnown(nextKey);
    setShown(next);
  }
  // A link to a step (#license, #inspection-RETURN) shows it, even hidden behind another.
  useEffect(
    () =>
      onHashTarget((element) => {
        if (element.dataset.step) setShown(Number(element.dataset.step));
      }),
    [],
  );
  return (
    <section aria-labelledby="steps" className="space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="steps" className="scroll-mt-24 text-[1.0625rem] font-semibold">
          {labels.title}
        </h2>
        <p className="text-muted text-[0.9375rem] tabular-nums">{labels.count}</p>
      </div>
      {steps.length > 1 && (
        <ol className="grid auto-cols-fr grid-flow-col gap-1.5">
          {steps.map((s, i) => (
            <li key={s.key}>
              <button
                type="button"
                aria-current={i === shown ? "step" : undefined}
                onClick={() => setShown(i)}
                className={`flex min-h-12 w-full items-center gap-2 border-t-4 pt-1 text-sm max-md:justify-center ${
                  i === shown ? "border-accent font-semibold" : "text-muted"
                } ${i !== shown && s.done ? "border-success" : ""} ${i !== shown && !s.done ? "border-line" : ""}`}
              >
                {s.done ? (
                  <LineIcon name="check" className="text-success size-6" />
                ) : (
                  <span className="border-field grid size-6 shrink-0 place-items-center rounded-full border-2 text-sm font-semibold tabular-nums">
                    {i + 1}
                  </span>
                )}
                <span className="max-md:sr-only">{s.short}</span>
                {s.done && <span className="sr-only">, {labels.done}</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
      {steps.map((s, i) => (
        <div
          key={s.key}
          id={s.id}
          data-step={i}
          hidden={i !== shown}
          className={`${PANEL} scroll-mt-24 space-y-4 p-4 md:p-6`}
        >
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-semibold md:text-xl">
              {s.title}
              {s.detail && (
                <span className="text-muted block text-[0.9375rem] font-normal">{s.detail}</span>
              )}
            </h3>
            <span
              className={`text-[0.9375rem] font-semibold whitespace-nowrap ${s.done ? "text-success" : "text-warning"}`}
            >
              {s.done ? labels.done : labels.todo}
            </span>
          </div>
          {s.body}
        </div>
      ))}
    </section>
  );
}
