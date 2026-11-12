"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { applyTheme, readTheme, subscribeTheme, type Theme } from "@/lib/theme";

const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };

const ICONS: Record<Theme, string> = {
  system: "M3 5h18v11H3zM8 20h8M12 16v4",
  light:
    "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  dark: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z",
};

/** One button cycling Automatic -> Light -> Dark. */
export function ThemeSwitcher() {
  const t = useTranslations("Nav");
  // Server snapshot is "system": the real value is read from localStorage after hydration.
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "system" as const);
  const mode = t(`theme.${theme}`);

  return (
    <button
      type="button"
      onClick={() => applyTheme(NEXT[theme])}
      aria-label={t("themeLabel", { mode })}
      title={t("themeLabel", { mode })}
      className="rounded-control hover:bg-surface grid size-11 shrink-0 place-items-center transition-colors"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={ICONS[theme]} />
      </svg>
    </button>
  );
}
