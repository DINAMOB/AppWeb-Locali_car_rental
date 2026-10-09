import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { auth } from "@/lib/auth"; // type-only: no server code reaches the browser

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>()],
});
