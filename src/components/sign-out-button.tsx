"use client";

import { useLocale } from "next-intl";
import { authClient } from "@/lib/auth-client";
import { NAV_LINK } from "./ui";

export function SignOutButton({ label }: { label: string }) {
  const locale = useLocale();
  return (
    <button
      type="button"
      className={`${NAV_LINK} text-muted hover:text-foreground`}
      onClick={async () => {
        await authClient.signOut();
        // Full page load: pages fetched while signed in must not stay in the browser's cache.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- see above
        window.location.assign(`/${locale}`);
      }}
    >
      {label}
    </button>
  );
}
