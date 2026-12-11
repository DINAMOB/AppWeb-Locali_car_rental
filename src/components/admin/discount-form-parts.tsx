// Pieces of the guided discount form (discount-form.tsx): a numbered question, a choice drawn as
// a button, a number of days.
import type { ReactNode } from "react";
import { Field } from "@/components/field";
import { FIELD_CONTROL, SUBSECTION_TITLE } from "@/components/ui";

/** A choice drawn as a button: the radio stays in the page for keyboards and screen readers. */
export const CHOICE =
  "rounded-control border-field bg-field-background hover:border-foreground has-[:checked]:border-transparent has-[:checked]:bg-selected has-[:checked]:text-selected-foreground has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 inline-flex min-h-11 cursor-pointer items-center gap-2 border px-4 py-2 text-sm font-medium";

export function Question({
  step,
  current,
  title,
  nav,
  children,
}: {
  step: number;
  /** The step shown on a phone; wider screens show every question. */
  current: number;
  title: string;
  nav: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset
      data-step={step}
      className={`space-y-3 border-t pt-5 ${step === current ? "" : "max-sm:hidden"}`}
    >
      <legend className={`${SUBSECTION_TITLE} float-left mb-3 flex w-full items-center gap-3`}>
        <span
          aria-hidden="true"
          className="bg-selected text-selected-foreground inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm"
        >
          {step}
        </span>
        {title}
      </legend>
      <div className="clear-both space-y-3">{children}</div>
      {nav}
    </fieldset>
  );
}

export function Choice({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className={CHOICE}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {checked && <span aria-hidden="true">✓</span>}
      {children}
    </label>
  );
}

export function NumberInput(props: {
  name: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  required?: boolean;
}) {
  return (
    <Field label={props.label} className="w-32">
      <input
        name={props.name}
        type="number"
        inputMode="numeric"
        min={1}
        max={props.max ?? 365}
        step={1}
        required={props.required}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className={FIELD_CONTROL}
      />
    </Field>
  );
}
