"use client";

import { useActionState } from "react";
import type { AgencySignState } from "@/app/[locale]/admin/bookings/[id]/contract/actions";
import { SignatureImage } from "@/components/signature-image";
import { SignaturePad } from "@/components/signature-pad";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";

/**
 * Staff signs for the agency with Locali's signature (drawn once by the owner) or, until there is
 * one, a signature drawn here, then chooses the customer's turn (owner
 * request): the link by email, or on site, on this device. Without a real email address, on site
 * only. The choice travels as the pressed button's `next` value.
 */
export function AgencySignForm({
  action,
  canEmail,
  stored,
  labels,
}: {
  action: (prev: AgencySignState, formData: FormData) => Promise<AgencySignState>;
  canEmail: boolean;
  /** Locali's signature, drawn once by the owner: put on the contract, nothing to draw. */
  stored: string | null;
  labels: {
    draw: string;
    drawHint: string;
    clear: string;
    drawRequired: string;
    signAndEmail: string;
    signAndOnSite: string;
    noEmail: string;
    stored: string;
    error: string;
    changed: string;
  };
}) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className="space-y-4">
      {stored ? (
        <div className="space-y-2">
          <p className="text-sm">{labels.stored}</p>
          <SignatureImage
            drawing={stored}
            label={labels.stored}
            className="bg-background rounded-control block h-20 w-56 border"
          />
        </div>
      ) : (
        <SignaturePad
          label={labels.draw}
          hint={labels.drawHint}
          clearLabel={labels.clear}
          requiredMessage={labels.drawRequired}
        />
      )}
      {!canEmail && <p className="text-muted text-sm">{labels.noEmail}</p>}
      <div className="flex flex-wrap gap-3">
        {canEmail && (
          <button
            type="submit"
            name="next"
            value="email"
            disabled={pending}
            className={BUTTON_PRIMARY}
          >
            {labels.signAndEmail}
          </button>
        )}
        <button
          type="submit"
          name="next"
          value="onsite"
          disabled={pending}
          className={canEmail ? BUTTON_SECONDARY : BUTTON_PRIMARY}
        >
          {labels.signAndOnSite}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-danger text-sm">
          {state.error === "changed" ? labels.changed : labels.error}
        </p>
      )}
    </form>
  );
}
