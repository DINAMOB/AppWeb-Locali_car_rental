"use client";

import { useLocale } from "next-intl";
import { LineIcon } from "./line-icon";
import { NAV_LINK } from "./ui";

/** `className`: another look where it stands alone (account page on a phone: a full button). */
export function SignOutButton({
  label,
  className,
  icon = false,
}: {
  label: string;
  className?: string;
  icon?: boolean;
}) {
  const locale = useLocale();
  return (
    <button
      type="button"
      className={className ?? `${NAV_LINK} text-muted hover:text-foreground`}
      onClick={async () => {
        // Loaded on click: the auth client (passkey, 2FA) would weigh on every page otherwise.
        const { authClient } = await import("@/lib/auth-client");
        await authClient.signOut();
        // Full page load: pages fetched while signed in must not stay in the browser's cache.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- see above
        window.location.assign(`/${locale}`);
      }}
    >
      {icon && <LineIcon name="signOut" />}
      {label}
    </button>
  );
}
