import "server-only";
import { z } from "zod";

// `KEY=""` in .env counts as not set.
const optional = z
  .string()
  .optional()
  .transform((v) => v?.trim() || undefined);

const schema = z
  .object({
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    // Google sign-in is optional: without these the button is simply hidden.
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    // Hosting provider shown on the legal notice (/legal); depends on the deployment.
    LEGAL_HOST_NAME: optional,
    LEGAL_HOST_ADDRESS: optional,
    LEGAL_HOST_PHONE: optional,
  })
  .refine((e) => Boolean(e.GOOGLE_CLIENT_ID) === Boolean(e.GOOGLE_CLIENT_SECRET), {
    message: "Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither.",
  });

export const env = schema.parse(process.env);
