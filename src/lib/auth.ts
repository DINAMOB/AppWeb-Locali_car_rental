import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { sendEmailAfterResponse } from "@/server/email";
import {
  changeEmailConfirmationEmail,
  emailLocale,
  passwordChangedEmail,
  resetPasswordEmail,
  verifyEmail,
  verifyNewEmail,
} from "@/server/email-templates";

const NO_OAUTH_TOKENS = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

export const isGoogleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Link valid 1 h (Better Auth default). Templates: src/server/email-templates.ts.
    sendResetPassword: async ({ user, url }) => {
      sendEmailAfterResponse(resetPasswordEmail(user.email, localeOf(user), user.name, url));
    },
    // A reset password logs out every other device (stolen session, shared computer).
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: async ({ user }) => {
      sendEmailAfterResponse(passwordChangedEmail(user.email, localeOf(user), user.name));
    },
  },
  // Active in production only (Better Auth default), per IP. Generous on sign-in: an agency or a
  // family shares one address. Kept in memory: each server instance counts on its own, and no
  // IP address is stored. Behind a proxy, it must set x-forwarded-for.
  rateLimit: {
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 300, max: 5 },
      "/send-verification-email": { window: 300, max: 5 },
      "/change-password": { window: 60, max: 5 },
      "/change-email": { window: 300, max: 5 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
      "/two-factor/verify-backup-code": { window: 60, max: 5 },
    },
  },
  // Sent at sign-up. Not required to sign in (no friction before a first booking), but a
  // verified email is what lets a Google login join an existing account (see below).
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    // Also the last step of an email change: Better Auth then passes the user with the NEW
    // address, while the database still holds the old one until the link is clicked.
    sendVerificationEmail: async ({ user, url }) => {
      const stored = await prisma.user.findUnique({
        where: { id: user.id },
        select: { email: true },
      });
      const template = stored && stored.email !== user.email ? verifyNewEmail : verifyEmail;
      sendEmailAfterResponse(template(user.email, localeOf(user), user.name, url));
    },
  },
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
    // From /account/profile. A verified address must first approve the change (link sent to it),
    // then the new address confirms itself (sendVerificationEmail above); only then is the email
    // replaced. An unverified address skips the first step. Never changed without a link.
    changeEmail: {
      enabled: true,
      sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
        sendEmailAfterResponse(
          changeEmailConfirmationEmail(user.email, localeOf(user), user.name, newEmail, url),
        );
      },
    },
    additionalFields: {
      // input: false -> cannot be set from sign-up or profile updates.
      // Only server code (admin actions, seed) may grant ADMIN.
      role: { type: "string", required: false, defaultValue: "CLIENT", input: false },
      locale: { type: "string", required: false, defaultValue: "fr" },
    },
  },
  // Google access, refresh and id tokens are only needed during sign-in: the app never calls
  // Google APIs afterwards, so they are not kept (minimisation, docs/legal.md section 3).
  databaseHooks: {
    account: {
      create: { before: async (account) => ({ data: { ...account, ...NO_OAUTH_TOKENS } }) },
      update: {
        before: async (account) => ({ data: { ...account, ...NO_OAUTH_TOKENS } }),
        // Password changed from /account/security: warn the owner, as after a reset.
        after: async (account, context) => {
          if (context?.path !== "/change-password") return;
          const user = await prisma.user.findUnique({
            where: { id: account.userId },
            select: { email: true, name: true, locale: true },
          });
          if (user) {
            sendEmailAfterResponse(passwordChangedEmail(user.email, localeOf(user), user.name));
          }
        },
      },
    },
    // The twoFactor plugin only asks for the code on email/password sign-in: a Google sign-in
    // would open a full session without it. Accounts with 2FA on must use their password.
    session: {
      create: {
        before: async (session, context) => {
          if (!context?.path.startsWith("/callback/")) return;
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { twoFactorEnabled: true },
          });
          if (user?.twoFactorEnabled) return false;
        },
      },
    },
  },
  advanced: {
    // Ids must be UUIDs: every table uses @db.Uuid.
    database: { generateId: "uuid" },
  },
  plugins: [
    // TOTP (authenticator app) + backup codes, table "TwoFactor" and User.twoFactorEnabled.
    // Required for admins in production (requireAdmin, src/server/auth.ts), optional for
    // customers. Secret and backup codes are stored encrypted with BETTER_AUTH_SECRET.
    twoFactor({ issuer: "Locali" }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;

/** Language of a user's emails: the `locale` additional field, set at sign-up. */
function localeOf(user: object) {
  return emailLocale((user as { locale?: unknown }).locale);
}
