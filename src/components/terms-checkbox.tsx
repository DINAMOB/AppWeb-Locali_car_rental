import { useTranslations } from "next-intl";
import { legalTags } from "@/components/legal-page";
import { TERMS_FIELD } from "@/lib/terms";

/**
 * "I accept the rental terms" box, never pre-ticked (docs/legal.md section 2).
 * Its value is the version shown (`version`: getCurrentTerms().version, read by the page); the
 * booking Server Action checks it with readTermsAcceptance() and stores it on the Booking.
 */
export function TermsCheckbox({ version }: { version: string }) {
  const t = useTranslations("Terms");
  return (
    <label className="flex items-start gap-3">
      <input
        type="checkbox"
        name={TERMS_FIELD}
        value={version}
        required
        className="accent-link mt-0.5 size-6 shrink-0"
      />
      <span>{t.rich("accept", { ...legalTags, version })}</span>
    </label>
  );
}
