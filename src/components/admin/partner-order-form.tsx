"use client";

import { useActionState } from "react";
import type { PartnerOrderState } from "@/app/[locale]/admin/sav/actions";
import { BUTTON_PRIMARY } from "@/components/ui";
import { OrderScanFields } from "./order-scan-fields";

/** Validates a courtesy booking's order form (D40): number and plate, typed or read from a photo. */
export function PartnerOrderForm({
  action,
  defaults,
  labels,
}: {
  action: (prev: PartnerOrderState, formData: FormData) => Promise<PartnerOrderState>;
  /** What was typed when the booking was made: not typed again. */
  defaults?: Parameters<typeof OrderScanFields>[0]["defaults"];
  labels: {
    fields: Parameters<typeof OrderScanFields>[0]["labels"];
    submit: string;
    done: string;
    errors: Record<NonNullable<PartnerOrderState["error"]>, string>;
  };
}) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="space-y-3">
      <OrderScanFields required defaults={defaults} labels={labels.fields} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON_PRIMARY}>
          {labels.submit}
        </button>
        <p aria-live="polite" className="text-sm empty:hidden">
          {state.error ? (
            <span className="text-danger">{labels.errors[state.error]}</span>
          ) : state.done ? (
            labels.done
          ) : null}
        </p>
      </div>
    </form>
  );
}
