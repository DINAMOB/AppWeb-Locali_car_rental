"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  BookingFormError,
  BookingFormState,
} from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_PRIMARY, PHONE_BACK, PHONE_BAR } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { ELAPSED_FIELD, HONEYPOT_FIELD } from "@/lib/bot-check";
import { showFieldError } from "@/lib/form-errors";
import { keepDetails } from "@/lib/kept-details";
import { OPTION_FIELD } from "@/lib/rental-options";

const FORM_ID = "booking-form";

/**
 * The booking page: the rental, then the form, and what is being bought beside them. On a wide
 * screen everything is on one page, the summary in view on the right with the order button. Below
 * lg the same blocks come one step at a time, with the total and the next button at the foot of
 * the screen. The fields exist once: a step only hides the others.
 */
export function BookingFlow({
  action,
  period,
  optionIds,
  expectedTotalCents,
  title,
  backHref,
  rental,
  steps,
  recap,
  taken,
  total,
  canOrder,
  labels,
  errors,
  errorFields = {},
}: {
  action: (prev: BookingFormState, formData: FormData) => Promise<BookingFormState>;
  period: Record<string, string>;
  /** Options ticked (D47), priced in the total. */
  optionIds: string[];
  /** The total shown: the server refuses the order if it has changed since. */
  expectedTotalCents: number;
  title: string;
  backHref: { pathname: string; query: Record<string, string> };
  /** First step, outside the order form: it holds forms of its own (options, promo code). */
  rental: { title: string; content: ReactNode };
  /** The next ones, inside the order form. */
  steps: { title: string; content: ReactNode }[];
  /** car: first step. price: last step. promo: first step. All three beside the form from lg. */
  recap: { car: ReactNode; price: ReactNode; promo: ReactNode };
  /** Shown when the car was taken in the meantime: other cars free on the same dates. */
  taken: ReactNode;
  total: string;
  /** false: the customer has something to settle first (said in the steps). */
  canOrder: boolean;
  labels: {
    /** "Step 2 of 3: your details", one per step. */
    progress: string[];
    back: string;
    previous: string;
    next: string;
    total: string;
    payAtAgency: string;
    payAtCounter: string;
    submit: string;
    submitting: string;
  };
  errors: Partial<Record<BookingFormError, string>>;
  /** The field behind an error: brought back in red after a refusal (lib/form-errors.ts). */
  errorFields?: Partial<Record<BookingFormError, string>>;
}) {
  const [state, run, pending] = useActionState(action, {});
  const [step, setStep] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const last = steps.length;
  const isTaken = state.error === "unavailable";

  // When the form appeared: the server refuses an order sent faster than a person can (bot-check).
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  // What is typed survives a change of car or of option (in memory only). Native events: the date
  // fields write hidden inputs and announce it with a native "change".
  useEffect(() => {
    const el = form.current;
    const keep = () => el && keepDetails(new FormData(el), [HONEYPOT_FIELD, ELAPSED_FIELD]);
    el?.addEventListener("input", keep);
    el?.addEventListener("change", keep);
    return () => {
      el?.removeEventListener("input", keep);
      el?.removeEventListener("change", keep);
    };
  }, []);

  // A refusal: back to the step of the field behind it, in red; else to the message.
  useEffect(() => {
    if (!state.error) return;
    const name = errorFields[state.error];
    const el = name ? form.current?.elements.namedItem(name) : null;
    const field = el instanceof RadioNodeList ? (el[0] as HTMLElement) : (el as HTMLElement | null);
    const holder = field?.closest<HTMLElement>("[data-step]");
    const later = setTimeout(() => {
      if (holder) setStep(Number(holder.dataset.step));
      requestAnimationFrame(() => {
        if (holder) showFieldError(form.current, name);
        else alert.current?.scrollIntoView({ block: "center" });
      });
    });
    return () => clearTimeout(later);
    // `errorFields` is a constant map; the state object changes on every answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function go(next: number) {
    setStep(next);
    requestAnimationFrame(() => {
      top.current?.scrollIntoView({ block: "start" });
      top.current?.focus({ preventScroll: true });
    });
  }

  function onNext() {
    // The browser checks this step's fields before moving on, and goes to the first wrong one.
    const here = form.current?.querySelector(`[data-step="${step}"]`);
    const wrong = [
      ...(here?.querySelectorAll<HTMLInputElement>("input, select, textarea") ?? []),
    ].find((el) => !el.checkValidity());
    if (wrong) wrong.reportValidity();
    else go(step + 1);
  }

  /** Below lg: only the current step shows. */
  const only = (n: number) => (step === n ? "" : "max-lg:hidden");
  const message = state.error && errors[state.error];
  const orderButton = (className: string) => (
    <button
      type="submit"
      form={FORM_ID}
      disabled={pending || isTaken}
      className={`${BUTTON_PRIMARY} min-h-14 w-full ${className}`}
    >
      {pending ? labels.submitting : labels.submit}
    </button>
  );

  return (
    <div data-booking-flow>
      <div data-phone-bar className={PHONE_BAR}>
        {step === 0 ? (
          <Link href={backHref} aria-label={labels.back} className={PHONE_BACK}>
            <LineIcon name="arrowLeft" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => go(step - 1)}
            aria-label={labels.previous}
            className={PHONE_BACK}
          >
            <LineIcon name="arrowLeft" />
          </button>
        )}
        <p className="min-w-0 flex-1 truncate font-semibold">{title}</p>
      </div>

      <div
        ref={top}
        tabIndex={-1}
        className="mx-[calc(50%-50vw)] scroll-mt-14 border-b px-[calc(50vw-50%)] py-3 outline-none lg:hidden"
      >
        <p className="text-[0.9375rem] font-semibold">{labels.progress[step]}</p>
        <div aria-hidden="true" className="mt-2.5 flex gap-1.5">
          {labels.progress.map((label, i) => (
            <span
              key={label}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-line"}`}
            />
          ))}
        </div>
      </div>

      <div className="grid items-start gap-6 pt-5 max-lg:pb-24 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-10 lg:pt-8">
        {/* From lg: one card, in view while the left column scrolls. Below: its parts take their
            place among the steps. */}
        <aside className="lg:bg-background lg:rounded-panel lg:shadow-raised max-lg:contents lg:sticky lg:top-20 lg:order-last lg:space-y-5 lg:border lg:p-6">
          <div className={only(0)}>{recap.car}</div>
          <div className={`max-lg:order-3 ${only(last)}`}>{recap.price}</div>
          {canOrder && (
            <div className="space-y-3 max-lg:hidden">
              {orderButton("")}
              <p className="text-muted text-sm">{labels.payAtCounter}</p>
            </div>
          )}
          <div className={`max-lg:order-3 ${only(0)}`}>{recap.promo}</div>
        </aside>

        <div className="min-w-0 space-y-10 max-lg:order-2">
          <div ref={alert} role="alert" className="empty:hidden">
            {isTaken
              ? taken
              : message && (
                  <p className="border-danger text-danger rounded-card flex items-start gap-3 border-2 p-4 font-medium">
                    <LineIcon name="alert" />
                    {message}
                  </p>
                )}
          </div>
          <section aria-label={rental.title} className={`space-y-10 ${only(0)}`}>
            {rental.content}
          </section>
          <form
            id={FORM_ID}
            ref={form}
            // Not <form action>: React would untick the terms box after a refusal.
            onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              formData.set(ELAPSED_FIELD, String(Date.now() - openedAt.current));
              startTransition(() => run(formData));
            }}
            className={`space-y-10 ${step === 0 ? "max-lg:hidden" : ""}`}
          >
            {Object.entries(period).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            {optionIds.map((id) => (
              <input key={id} type="hidden" name={OPTION_FIELD} value={id} />
            ))}
            <input type="hidden" name="expectedTotalCents" value={expectedTotalCents} />
            {/* Robot trap (bot-check): off screen, out of the tab order, hidden from readers. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <input
                type="text"
                name={HONEYPOT_FIELD}
                tabIndex={-1}
                autoComplete="off"
                defaultValue=""
              />
            </div>
            {steps.map((s, i) => (
              <div key={s.title} data-step={i + 1} className={`space-y-10 ${only(i + 1)}`}>
                {s.content}
              </div>
            ))}
          </form>
        </div>
      </div>

      {/* Below lg: the total and the next step, always under the thumb. */}
      <div className="bg-background shadow-raised fixed inset-x-0 bottom-0 z-40 border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-[6vw] lg:hidden print:hidden">
        {step < last ? (
          <div className="flex items-center justify-between gap-4">
            <p className="min-w-0">
              <span className="font-display block text-[2rem] leading-none tabular-nums">
                {total}
              </span>
              <span className="text-muted mt-0.5 block text-sm leading-tight">
                {labels.payAtAgency}
              </span>
            </p>
            <button
              type="button"
              onClick={onNext}
              className={`${BUTTON_PRIMARY} min-h-13 shrink-0 px-7`}
            >
              {labels.next}
            </button>
          </div>
        ) : (
          <>
            <p className="flex items-baseline justify-between gap-4">
              <span className="text-[0.9375rem]">{labels.total}</span>
              <span className="font-display text-[1.75rem] leading-none tabular-nums">{total}</span>
            </p>
            {canOrder && orderButton("mt-2")}
          </>
        )}
      </div>
    </div>
  );
}
