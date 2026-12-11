import { connection } from "next/server";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { isGoogleEnabled } from "@/lib/auth";

type Mode = "sign-in" | "sign-up";

/**
 * The sign-in or sign-up form, with the Google option read when the page is served. The image is
 * built without the Google keys: read at build, the flag was baked into the static HTML without
 * the button while the server sent it with one, and React threw a hydration error (#418). The
 * static shell keeps the email form; the version with Google replaces it in the same response.
 */
export function AuthFormWithProviders({ mode }: { mode: Mode }) {
  return (
    <Suspense fallback={<AuthForm mode={mode} googleEnabled={false} />}>
      <RequestTimeAuthForm mode={mode} />
    </Suspense>
  );
}

async function RequestTimeAuthForm({ mode }: { mode: Mode }) {
  await connection();
  return <AuthForm mode={mode} googleEnabled={isGoogleEnabled} />;
}
