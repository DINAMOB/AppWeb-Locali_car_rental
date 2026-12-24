"use client";

import { OPTION_FIELD } from "@/lib/rental-options";

/**
 * Options of the car (D47) as checkboxes, inside a GET form of the page: ticking one reloads the
 * page with the option in the address, so the summary and the total are priced by the server
 * (quoteRental), the same way the order will be. Texts and prices come formatted from the page.
 */
export function OptionsPicker({
  legend,
  options,
  chosen,
  submitLabel,
}: {
  legend: string;
  options: { id: string; name: string; description: string; price: string }[];
  chosen: string[];
  /** Without JavaScript: the button that applies the choice. */
  submitLabel: string;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="font-display text-[1.75rem] sm:text-[2rem]">{legend}</legend>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {options.map((o) => (
          <OptionRow
            key={o.id}
            {...o}
            value={o.id}
            defaultChecked={chosen.includes(o.id)}
            onChange={(_, form) => form?.requestSubmit()}
          />
        ))}
      </div>
      <noscript>
        <button type="submit" className="text-link text-sm underline">
          {submitLabel}
        </button>
      </noscript>
    </fieldset>
  );
}

/** One option: a box to tick, never ticked beforehand, with what the rental comes to with it. */
export function OptionRow({
  name,
  description,
  price,
  value,
  checked,
  defaultChecked,
  onChange,
}: {
  name: string;
  description: string;
  price: string;
  value?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange: (on: boolean, form: HTMLFormElement | null) => void;
}) {
  return (
    <label className="has-checked:border-foreground has-checked:ring-foreground border-field hover:border-foreground rounded-control flex min-h-16 cursor-pointer items-center gap-3.5 border px-4 py-3 transition-colors has-checked:ring-1">
      <input
        type="checkbox"
        name={value ? OPTION_FIELD : undefined}
        value={value}
        checked={checked}
        defaultChecked={defaultChecked}
        onChange={(e) => onChange(e.currentTarget.checked, e.currentTarget.form)}
        className="accent-selected size-6 shrink-0"
      />
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold">{name}</span>
        <span className="text-[0.9375rem] font-semibold tabular-nums">{price}</span>
        {description && (
          <span className="text-muted w-full text-sm text-pretty">{description}</span>
        )}
      </span>
    </label>
  );
}
