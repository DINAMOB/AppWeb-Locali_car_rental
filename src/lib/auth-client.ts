import { passkeyClient } from "@better-auth/passkey/client";
import { inferAdditionalFields, twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { auth } from "@/lib/auth"; // type-only: no server code reaches the browser
import { isAdmin, isDeveloper } from "@/server/roles"; // pure helpers, no server code

export const authClient = createAuthClient({
  // No onTwoFactorRedirect: each sign-in button opens the code page itself with
  // useRouter (see twoFactorPath), so the destination it knows is kept.
  plugins: [inferAdditionalFields<typeof auth>(), twoFactorClient(), passkeyClient()],
});

/**
 * Where a sign-in without ?next= lands: the back office for staff, the developer space for the
 * developer, the customer area for everyone else. `user` is the sign-in answer's user, if any.
 */
export function homePath(locale: string, user: unknown): string {
  const role = (user as { role?: unknown } | null | undefined)?.role;
  const who = { role: typeof role === "string" ? role : null };
  if (isDeveloper(who)) return `/${locale}/developer`;
  return `/${locale}${isAdmin(who) ? "/admin" : "/account"}`;
}

/** True when signIn.email accepted the password but still waits for the 2FA code. */
export function needsSecondFactor(data: unknown): boolean {
  return typeof data === "object" && data !== null && "twoFactorRedirect" in data;
}

/**
 * Second sign-in step, landing on `destination` (a locale-prefixed path) afterwards. `data` is
 * the sign-in answer: its twoFactorMethods says whether the account uses the app or email codes,
 * so the page opens on the right one (?method=email).
 */
export function twoFactorPath(locale: string, destination: string | null, data?: unknown): string {
  const methods = (data as { twoFactorMethods?: unknown } | undefined)?.twoFactorMethods;
  const emailOnly = Array.isArray(methods) && methods.includes("otp") && !methods.includes("totp");
  // No destination: the code page sends the person to their home once the role is known.
  const query = new URLSearchParams();
  if (destination) query.set("next", destination);
  if (emailOnly) query.set("method", "email");
  const search = query.toString();
  return `/${locale}/two-factor${search ? `?${search}` : ""}`;
}
