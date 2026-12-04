"use client";

import { useLocale } from "next-intl";
import { useEffect, useId, useState, type ComponentProps } from "react";
import { countryNames } from "@/lib/countries";

/**
 * Country of an address: a free text field that suggests the countries while typing ("Fr" offers
 * France…), names in the page's language. Any text stays allowed: the server checks only its length.
 * The list is filled in the browser only: its country names may differ from the server's.
 */
export function CountryField(props: Omit<ComponentProps<"input">, "list" | "type">) {
  const locale = useLocale();
  const listId = useId();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only data, read once
    setNames(countryNames(locale));
  }, [locale]);
  return (
    <>
      <input {...props} list={listId} />
      <datalist id={listId}>
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}
