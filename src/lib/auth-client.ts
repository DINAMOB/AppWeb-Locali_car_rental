import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { auth } from "@/lib/auth"; // type-only: no server code reaches the browser

export const authClient = createAuthClient({
  // No onTwoFactorRedirect: each sign-in button opens the code page itself with
  // useRouter (see twoFactorPath), so the destination it knows is kept.
  plugins: [inferAdditionalFields<typeof auth>(), twoFactorClient()],
});

/** True when signIn.email accepted the password but still waits for the 2FA code. */
export function needsSecondFactor(data: unknown): boolean {
  return typeof data === "object" && data !== null && "twoFactorRedirect" in data;
}

/** Second sign-in step, landing on `destination` (a locale-prefixed path) afterwards. */
export function twoFactorPath(locale: string, destination: string): string {
  return `/${locale}/two-factor?next=${encodeURIComponent(destination)}`;
}
