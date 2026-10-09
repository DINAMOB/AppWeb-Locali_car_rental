import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";

export const isGoogleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: { enabled: true },
  // Setup: docs/google-sign-in.md. Account linking keeps Better Auth defaults on purpose:
  // a Google login only joins an existing account whose email is already verified
  // (requireLocalEmailVerified), which blocks pre-registration account takeover.
  socialProviders: isGoogleEnabled
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID!,
          clientSecret: env.GOOGLE_CLIENT_SECRET!,
          prompt: "select_account", // shared family computers: always ask which account
        },
      }
    : {},
  user: {
    additionalFields: {
      // input: false -> cannot be set from sign-up or profile updates.
      // Only server code (admin actions, seed) may grant ADMIN.
      role: { type: "string", required: false, defaultValue: "CLIENT", input: false },
      locale: { type: "string", required: false, defaultValue: "fr" },
    },
  },
  advanced: {
    // Ids must be UUIDs: every table uses @db.Uuid.
    database: { generateId: "uuid" },
  },
  plugins: [nextCookies()], // must stay last
});

export type Session = typeof auth.$Infer.Session;
