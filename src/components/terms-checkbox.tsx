import { useTranslations } from "next-intl";
import { legalTags } from "@/components/legal-page";
import { TERMS, TERMS_FIELD } from "@/lib/terms";

/**
 * "I accept the rental terms" box, never pre-ticked (docs/legal.md section 2).
 * Its value is the version shown; the booking Server Action checks it with
 * readTermsAcceptance() and stores it on the Booking.
 */
export function TermsCheckbox() {
  const t = useTranslations("Terms");
  return (
    <label className="flex items-start gap-3">
      <input
        type="checkbox"
        name={TERMS_FIELD}
        value={TERMS.version}
        required
        className="accent-primary mt-1 size-5 shrink-0"
      />
      <span>{t.rich("accept", { ...legalTags, version: TERMS.version })}</span>
    </label>
  );
}
