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
    <fieldset className="space-y-2">
      <legend className="font-semibold">{legend}</legend>
      {options.map((o) => (
        <label
          key={o.id}
          className="has-checked:border-accent rounded-card flex cursor-pointer items-start gap-3 border p-3"
        >
          <input
            type="checkbox"
            name={OPTION_FIELD}
            value={o.id}
            defaultChecked={chosen.includes(o.id)}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
            className="accent-link mt-0.5 size-6 shrink-0"
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-medium">{o.name}</span>
              <span className="text-sm tabular-nums">{o.price}</span>
            </span>
            {o.description && (
              <span className="text-muted block text-sm text-pretty">{o.description}</span>
            )}
          </span>
        </label>
      ))}
      <noscript>
        <button type="submit" className="text-link text-sm underline">
          {submitLabel}
        </button>
      </noscript>
    </fieldset>
  );
}
