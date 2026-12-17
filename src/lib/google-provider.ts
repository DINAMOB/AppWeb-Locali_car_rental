/**
 * Options of the Google sign-in (docs/google-sign-in.md). Only the redirect flow, which comes
 * back through /callback/google where the second step is asked (socialTwoFactor): the id_token
 * sign-in (POST /sign-in/social with an idToken) would open a session at once, without it.
 */
export function googleProviderOptions(clientId: string, clientSecret: string) {
  return {
    clientId,
    clientSecret,
    prompt: "select_account" as const, // shared family computers: always ask which account
    disableIdTokenSignIn: true,
  };
}
