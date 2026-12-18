"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { MIN_ADDRESS_QUERY, type AddressSuggestion } from "@/lib/address-search";
import type { CommuneKind, CommuneSuggestion } from "@/lib/commune-search";
import { fillField, SuggestInput } from "@/components/suggest-input";

/**
 * Street line of the driver form, checked against the national address base while typing
 * (owner request). Picking a suggestion fills the street, postcode and city of the same form.
 * Typing on is always allowed: an address the base does not know is only flagged, never refused.
 */
export function AddressField({
  name = "addressLine",
  defaultValue,
  required = true,
  fillForm = true,
  placeholder,
  maxLength = 200,
  className,
  follow,
  "aria-describedby": describedBy,
}: {
  name?: string;
  defaultValue: string;
  required?: boolean;
  /** Copies this other field of the form until it is typed apart (SuggestInput). */
  follow?: string;
  /** Picking a suggestion also fills postalCode, city and country (the driver form). */
  fillForm?: boolean;
  placeholder?: string;
  maxLength?: number;
  className: string;
  "aria-describedby"?: string;
}) {
  const t = useTranslations("Common.address");
  /** "unknown": searched, nothing matched; null otherwise (a picked address says nothing). */
  const [status, setStatus] = useState<"unknown" | null>(null);
  return (
    <SuggestInput<AddressSuggestion>
      name={name}
      defaultValue={defaultValue}
      required={required}
      follow={follow}
      placeholder={placeholder}
      maxLength={maxLength}
      autoComplete="street-address"
      className={className}
      aria-describedby={describedBy}
      listLabel={t("suggestions")}
      minQuery={MIN_ADDRESS_QUERY}
      searchUrl={(q) => `/api/address?q=${encodeURIComponent(q)}`}
      valueOf={(s) => s.line}
      onTyped={() => setStatus(null)}
      onSearched={(list) => setStatus(list.length === 0 ? "unknown" : null)}
      onPick={(s, form) => {
        setStatus(null);
        if (!fillForm) return;
        fillField(form, "postalCode", s.postcode);
        fillField(form, "city", s.city);
        fillField(form, "country", "France");
      }}
      status={status === "unknown" ? <span className="text-muted">{t("unknown")}</span> : null}
    />
  );
}

/**
 * Postcode or city of the driver form, with the communes matching what is typed ("974", "Le Tam").
 * Picking one fills both, and the country. Anything can still be typed (abroad, a new commune).
 */
export function CommuneField({
  kind,
  defaultValue,
  required = true,
  className,
}: {
  kind: CommuneKind;
  defaultValue: string;
  required?: boolean;
  className: string;
}) {
  const t = useTranslations("Common.address");
  return (
    <SuggestInput<CommuneSuggestion>
      name={kind === "postcode" ? "postalCode" : "city"}
      defaultValue={defaultValue}
      required={required}
      maxLength={kind === "postcode" ? 12 : 100}
      autoComplete={kind === "postcode" ? "postal-code" : "address-level2"}
      inputMode={kind === "postcode" ? "numeric" : "text"}
      className={className}
      listLabel={t("communes")}
      minQuery={kind === "postcode" ? 3 : 2}
      searchUrl={(q) => `/api/address/communes?kind=${kind}&q=${encodeURIComponent(q)}`}
      valueOf={(s) => (kind === "postcode" ? s.postcode : s.city)}
      onPick={(s, form) => {
        fillField(
          form,
          kind === "postcode" ? "city" : "postalCode",
          kind === "postcode" ? s.city : s.postcode,
        );
        fillField(form, "country", "France");
      }}
    />
  );
}
