"use client";

import { useState, type ReactNode } from "react";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";
import { FIELD_CONTROL, FIELD_PICKER } from "@/components/ui";
import { PARTNER_PARAM } from "@/lib/service-partner";

/**
 * Departure, return and, for an after-sales courtesy car already out (D34, D42), its order form.
 * A courtesy car may have no return date yet: the field is then optional and the car stays held
 * until its reception (owner request 2026-12-24).
 */
export function PaperPeriodFields({
  start,
  orderFields,
  slots,
  defaultTime,
  labels,
}: {
  /** The departure fields, rendered by the page. */
  start: ReactNode;
  /** The partner's order form fields (number, plate, repair order), shown for a courtesy car. */
  orderFields: ReactNode;
  slots: readonly string[];
  defaultTime: string;
  labels: {
    sav: string;
    savHint: string;
    return: string;
    date: string;
    time: string;
    openEndHint: string;
  };
}) {
  const [sav, setSav] = useState(false);
  return (
    <>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name={PARTNER_PARAM}
          value="1"
          checked={sav}
          onChange={(e) => setSav(e.target.checked)}
          className="mt-1"
        />
        <span>
          <span className="font-medium">{labels.sav}</span>
          <span className="text-muted block">{labels.savHint}</span>
        </span>
      </label>
      {/* Hidden, not removed: what was typed or read from a photo stays if the box is ticked again. */}
      <div hidden={!sav}>{orderFields}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        {start}
        <div className="space-y-1">
          <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
            <legend className="sr-only">{labels.return}</legend>
            <Field label={labels.return}>
              <DateField
                name="end"
                required={!sav}
                after="start"
                aria-label={`${labels.return}, ${labels.date}`}
                className={FIELD_PICKER}
              />
            </Field>
            <Field label={labels.time}>
              <select
                name="endTime"
                defaultValue={defaultTime}
                aria-label={`${labels.return}, ${labels.time}`}
                className={FIELD_CONTROL}
              >
                {slots.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          </fieldset>
          {sav && <p className="text-muted text-sm">{labels.openEndHint}</p>}
        </div>
      </div>
    </>
  );
}
