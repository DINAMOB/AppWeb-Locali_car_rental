"use server";

import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { LEGAL_FIELDS, type LegalInfo } from "@/lib/legal-info";
import { parseTermsMarkup, TERMS_VERSION_PATTERN } from "@/lib/terms";
import { parseDrawing } from "@/lib/signature-drawing";
import { requireAdmin, requireOwner } from "@/server/auth";
import { setAgencySignature } from "@/server/site-settings";
import { getCurrentTerms, publishTerms, saveLegalInfo } from "@/server/legal-documents";

/** Publisher details form. Empty field = not known yet ("to be completed" on the site). */
export async function saveLegalInfoAction(pageLocale: string, formData: FormData): Promise<void> {
  const { user } = await requireAdmin("LEGAL");
  const info = Object.fromEntries(
    LEGAL_FIELDS.map((field) => {
      const value = String(formData.get(field) ?? "")
        .trim()
        .slice(0, 300);
      return [field, value || null];
    }),
  ) as LegalInfo;
  await saveLegalInfo(user, info);
  redirect({ href: "/admin/legal?saved=legal", locale: toLocale(pageLocale) });
}

export type PublishTermsState = {
  error?:
    | "invalidVersion"
    | "versionNotLater"
    | "versionTaken"
    | "invalidFr"
    | "invalidEn"
    | "sectionCount";
  /** Values for the error message. */
  current?: string;
  fr?: number;
  en?: number;
};

/** New version of the terms, in both languages. In force at once for new bookings. */
export async function publishTermsAction(
  pageLocale: string,
  _previous: PublishTermsState,
  formData: FormData,
): Promise<PublishTermsState> {
  const { user } = await requireAdmin("LEGAL");
  const version = String(formData.get("version") ?? "").trim();
  if (!TERMS_VERSION_PATTERN.test(version)) return { error: "invalidVersion" };
  const fr = parseTermsMarkup(String(formData.get("fr") ?? ""));
  if (!fr) return { error: "invalidFr" };
  const en = parseTermsMarkup(String(formData.get("en") ?? ""));
  if (!en) return { error: "invalidEn" };
  // Same articles in both languages: a contract in English must say what the French one says.
  if (fr.length !== en.length) return { error: "sectionCount", fr: fr.length, en: en.length };

  const result = await publishTerms(user, {
    version,
    draft: formData.get("draft") === "on",
    sections: { fr, en },
  });
  if (!result.ok) return { error: result.error, current: (await getCurrentTerms()).version };
  redirect({ href: "/admin/legal?saved=terms", locale: toLocale(pageLocale) });
  return {};
}

/** Locali's signature for the agency (owner request): the owner only, drawn on the page. */
export async function saveAgencySignatureAction(
  pageLocale: string,
  formData: FormData,
): Promise<void> {
  const { user } = await requireOwner();
  const drawing = parseDrawing(formData.get("drawing"));
  if (drawing) await setAgencySignature(user, drawing, new Date());
  redirect({
    href: drawing ? "/admin/legal?saved=signature" : "/admin/legal",
    locale: toLocale(pageLocale),
  });
}
