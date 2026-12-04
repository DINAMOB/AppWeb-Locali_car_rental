"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type ComponentProps, type ReactNode } from "react";

/**
 * Password input with a show/hide button. Not wrapped in <label>: the button may not
 * live inside one. Extra props (react-hook-form's register(), autoComplete…) go to the input.
 */
export function PasswordField({
  label,
  below,
  ...inputProps
}: { label: string; below?: ReactNode } & Omit<ComponentProps<"input">, "type" | "id">) {
  const t = useTranslations("Auth");
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="space-y-1">
      {/* The frame of a field (globals.css .field), label inside; a div, the button cannot sit in a label. */}
      <div className="field pr-12">
        <label htmlFor={id} className="field-label">
          {label}
        </label>
        <input
          {...inputProps}
          id={id}
          type={visible ? "text" : "password"}
          className="field-control"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          // Fixed name + pressed state: "Show password, pressed" reads right; a name that
          // changes as well would say "Hide password, pressed".
          aria-pressed={visible}
          aria-label={t("showPassword")}
          title={t(visible ? "hidePassword" : "showPassword")}
          className="text-muted hover:text-foreground focus-visible:ring-accent absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded focus-visible:ring-2 focus-visible:outline-none"
        >
          <EyeIcon crossed={visible} />
        </button>
      </div>
      {below}
    </div>
  );
}

/** Eye (password hidden, click to show) or crossed eye (shown, click to hide). */
function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="M3 3l18 18" />}
    </svg>
  );
}
