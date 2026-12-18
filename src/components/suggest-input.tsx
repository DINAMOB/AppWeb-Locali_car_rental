"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * A text input that suggests values while typing (WAI-ARIA combobox): arrows move in the list,
 * Enter picks, Escape closes. Typing on is always allowed. Shared by the street, postcode and
 * city fields; each says where to look and what a pick fills.
 */
export function SuggestInput<T extends { label: string }>({
  name,
  defaultValue,
  required,
  placeholder,
  maxLength,
  autoComplete,
  inputMode,
  className,
  listLabel,
  minQuery,
  searchUrl,
  valueOf,
  onPick,
  onSearched,
  onTyped,
  status,
  follow,
  "aria-describedby": describedBy,
}: {
  name: string;
  /** Name of another field of the form this one copies until it is typed apart. */
  follow?: string;
  defaultValue: string;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
  inputMode?: "text" | "numeric";
  className: string;
  listLabel: string;
  minQuery: number;
  /** The route to ask for the trimmed text. */
  searchUrl: (q: string) => string;
  /** What the field shows once a suggestion is picked. */
  valueOf: (s: T) => string;
  /** Fills the rest of the form. */
  onPick?: (s: T, form: HTMLFormElement | null) => void;
  onSearched?: (results: T[]) => void;
  onTyped?: () => void;
  /** A line under the field (polite live region). */
  status?: ReactNode;
  "aria-describedby"?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const [results, setResults] = useState<T[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const typed = useRef(false);
  // The callbacks change on every render of the parent: read the latest without refetching.
  const searched = useRef(onSearched);
  useEffect(() => {
    searched.current = onSearched;
  });

  // A form emptied by reset() (a saved amendment) empties this field too: its value is React's.
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const onReset = () => {
      typed.current = false;
      setValue(defaultValue);
      setOpen(false);
    };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);

  // Another field's pick sets this one's DOM value (see fillField): follow it.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const onFill = () => {
      typed.current = false;
      setValue(el.dataset.filled ?? el.value);
      setOpen(false);
    };
    el.addEventListener("suggest-fill", onFill);
    return () => el.removeEventListener("suggest-fill", onFill);
  }, []);

  // `follow`: copies another field of the form while it still shows the same text (the return
  // place starts as the pick-up place). Typing something else here stops it.
  useEffect(() => {
    const el = input.current;
    const other = follow ? el?.form?.elements.namedItem(follow) : null;
    if (!el || !(other instanceof HTMLInputElement)) return;
    let last = other.value;
    const onOther = () => {
      if (el.value === last && el.value !== other.value) {
        // The DOM value first: AutoSubmitForm may send the form within this same event.
        el.value = other.value;
        typed.current = false;
        setValue(other.value);
      }
      last = other.value;
    };
    other.addEventListener("input", onOther);
    other.addEventListener("change", onOther);
    return () => {
      other.removeEventListener("input", onOther);
      other.removeEventListener("change", onOther);
    };
  }, [follow]);

  useEffect(() => {
    if (!typed.current) return;
    const q = value.trim();
    if (q.length < minQuery) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(searchUrl(q), { signal: controller.signal });
        const list: T[] = res.ok ? await res.json() : [];
        setResults(list);
        setOpen(list.length > 0);
        setActive(-1);
        searched.current?.(list);
      } catch {
        // Offline or aborted: no suggestion, the field works as before.
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // searchUrl is a pure function of q, declared inline by each field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, minQuery]);

  function pick(s: T) {
    typed.current = false;
    setValue(valueOf(s));
    setOpen(false);
    // Tell the form (AutoSubmitForm reprices the delivery on "change").
    requestAnimationFrame(() =>
      input.current?.dispatchEvent(new Event("change", { bubbles: true })),
    );
    onPick?.(s, input.current?.form ?? null);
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
        autoComplete={autoComplete}
        inputMode={inputMode}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
        aria-describedby={[describedBy, status !== undefined && `${id}-status`]
          .filter(Boolean)
          .join(" ")}
        value={value}
        onChange={(e) => {
          typed.current = true;
          setValue(e.target.value);
          onTyped?.();
          // Too short to look up: the old suggestions go now, not in the effect.
          if (e.target.value.trim().length < minQuery) {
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
          aria-label={listLabel}
          className="bg-background shadow-raised rounded-card absolute inset-x-0 top-full z-20 mt-1 max-h-64 min-w-56 overflow-y-auto border py-1"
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
      {status !== undefined && (
        <p id={`${id}-status`} aria-live="polite" className="mt-1 text-sm empty:hidden">
          {status}
        </p>
      )}
    </div>
  );
}

/**
 * Sets another field of the form. A suggest field among them follows (its value is React's,
 * a bare DOM write would be undone at its next render).
 */
export function fillField(form: HTMLFormElement | null, name: string, value: string) {
  const field = form?.elements.namedItem(name);
  if (!(field instanceof HTMLInputElement)) return;
  field.value = value;
  field.dataset.filled = value;
  field.dispatchEvent(new Event("suggest-fill"));
}
