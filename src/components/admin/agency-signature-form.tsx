"use client";

import { SignaturePad } from "@/components/signature-pad";
import { BUTTON_PRIMARY } from "@/components/ui";

/** The owner draws Locali's signature (src/server/site-settings.ts); the server checks it again. */
export function AgencySignatureForm({
  action,
  labels,
}: {
  action: (formData: FormData) => Promise<void>;
  labels: { draw: string; hint: string; clear: string; required: string; save: string };
}) {
  return (
    <form action={action} className="max-w-xl space-y-3">
      <SignaturePad
        label={labels.draw}
        hint={labels.hint}
        clearLabel={labels.clear}
        requiredMessage={labels.required}
      />
      <button type="submit" className={BUTTON_PRIMARY}>
        {labels.save}
      </button>
    </form>
  );
}
