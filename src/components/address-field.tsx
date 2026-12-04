"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { MIN_ADDRESS_QUERY, type AddressSuggestion } from "@/lib/address-search";

/**
 * Street line of the driver form, checked against the national address base while typing
 * (owner request). Picking a suggestion fills the street, postcode and city of the same form.
 * Typing on is always allowed: an address the base does not know is only flagged, never refused.
 * A combobox (WAI-ARIA): arrows move in the list, Enter picks, Escape closes.
 */
export function AddressField({
  name = "addressLine",
  defaultValue,
  required = true,
  fillForm = true,
  placeholder,
  maxLength = 200,
  className,
  "aria-describedby": describedBy,
}: {
  name?: string;
  defaultValue: string;
  required?: boolean;
  /** Picking a suggestion also fills postalCode, city and country (the driver form). */
  fillForm?: boolean;
  placeholder?: string;
  maxLength?: number;
  className: string;
  "aria-describedby"?: string;
}) {
  const t = useTranslations("Common.address");
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const [results, setResults] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  /** "found": picked from the base; "unknown": searched, nothing matched; null: not checked. */
  const [status, setStatus] = useState<"found" | "unknown" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const typed = useRef(false);

  // A form emptied by reset() (a saved amendment) empties this field too: its value is React's.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const onReset = () => {
      typed.current = false;
      setValue(defaultValue);
      setStatus(null);
      setOpen(false);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);

  useEffect(() => {
    if (!typed.current) return;
    const q = value.trim();
    if (q.length < MIN_ADDRESS_QUERY) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/address?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        const list: AddressSuggestion[] = res.ok ? await res.json() : [];
        setResults(list);
        setOpen(list.length > 0);
        setActive(-1);
        setStatus(list.length === 0 ? "unknown" : null);
      } catch {
        // Offline or aborted: no suggestion, the field works as before.
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  function pick(s: AddressSuggestion) {
    typed.current = false;
    setValue(s.line);
    setOpen(false);
    setStatus("found");
    // Tell the form (AutoSubmitForm reprices the delivery on "change").
    requestAnimationFrame(() =>
      input.current?.dispatchEvent(new Event("change", { bubbles: true })),
    );
    if (!fillForm) return;
    const form = input.current?.form;
    const set = (name: string, v: string) => {
      const field = form?.elements.namedItem(name);
      if (field instanceof HTMLInputElement) field.value = v;
    };
    set("postalCode", s.postcode);
    set("city", s.city);
    set("country", "France");
  }

  const listId = `${id}-list`;
  return (
    <div className="relative">
      <input
        ref={input}
        name={name}
        required={required}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete="street-address"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
        aria-describedby={[describedBy, `${id}-status`].filter(Boolean).join(" ")}
        value={value}
        onChange={(e) => {
          typed.current = true;
          setValue(e.target.value);
          setStatus(null);
          // Too short to look up: the old suggestions go now, not in the effect.
          if (e.target.value.trim().length < MIN_ADDRESS_QUERY) {
            setResults([]);
            setOpen(false);
          }
        }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className={className}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("suggestions")}
          className="bg-background shadow-raised rounded-card absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto border py-1"
        >
          {results.map((s, i) => (
            <li
              key={s.label}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, not click: the input's blur would close the list first.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              className="aria-selected:bg-surface hover:bg-surface cursor-pointer px-3 py-2 text-sm"
            >
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <p id={`${id}-status`} aria-live="polite" className="mt-1 text-sm empty:hidden">
        {status === "found" && <span className="text-muted">{t("found")}</span>}
        {status === "unknown" && <span className="text-muted">{t("unknown")}</span>}
      </p>
    </div>
  );
}
