"use client";

import { useLocale } from "next-intl";
import { NAV_LINK } from "./ui";

export function SignOutButton({ label }: { label: string }) {
  const locale = useLocale();
  return (
    <button
      type="button"
      className={`${NAV_LINK} text-muted hover:text-foreground`}
      onClick={async () => {
        // Loaded on click: the auth client (passkey, 2FA) would weigh on every page otherwise.
        const { authClient } = await import("@/lib/auth-client");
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
