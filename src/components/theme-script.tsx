"use client";

import { THEME_INIT_SCRIPT } from "@/lib/theme";

/**
 * Inline theme script, run by the browser while parsing the server HTML (before first paint).
 * When React renders it on the client (re-render of the root layout), a JS <script> would trigger
 * "Encountered a script tag while rendering React component" and never run anyway: give it a
 * non-JS type there so React treats it as an inert data block.
 */
export function ThemeScript() {
  return (
    <script
      type={typeof window === "undefined" ? undefined : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
    />
  );
}
