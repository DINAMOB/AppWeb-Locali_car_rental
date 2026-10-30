import { hasLocale } from "next-intl";
import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["fr", "en"],
  defaultLocale: "fr",
});

export type Locale = (typeof routing.locales)[number];

/**
 * Locale passed to a Server Action by its form. Server Actions cannot read the [locale] root
 * param (next/root-params, hence getLocale(), is not supported there), so the page or form
 * binds it; anything unknown falls back to the default.
 */
export function toLocale(value: unknown): Locale {
  return hasLocale(routing.locales, value) ? value : routing.defaultLocale;
}
