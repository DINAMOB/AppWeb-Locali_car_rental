import "server-only";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { verifyJWT } from "better-auth/crypto";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { hasRealEmail } from "@/lib/client-email";
import { env } from "@/lib/env";
import { googleProviderOptions } from "@/lib/google-provider";
import { isPlainPersonName } from "@/lib/person-name";
import { prisma } from "@/lib/prisma";
import { socialTwoFactor } from "@/lib/social-two-factor";
import { vpnSignIn } from "@/lib/vpn-sign-in";
import { sendEmailAfterResponse } from "@/server/email";
import { applyPasswordReset, hasPassword } from "@/server/password-reset";
import {
  changeEmailConfirmationEmail,
  emailLocale,
  accountSetupEmail,
  passwordChangedEmail,
  resetPasswordEmail,
  twoFactorCodeEmail,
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

/** Codes by email need a mail server: without one, nobody is offered this method. */
export const isEmailCodeEnabled = Boolean(env.SMTP_HOST);

/**
 * Whether an account had a password when its reset link was used: read by the before hook of
 * /reset-password (below), before Better Auth writes the new one, then by onPasswordReset in the
 * same request. Missing = treated as "had one" (nothing confirmed).
 */
const hadPasswordAtReset = new Map<string, { had: boolean; linkSentAt: Date }>();

/**
 * The links of /verify-email are signed for an address, not for an account nor a session, and open
 * a session. Two of them work only for someone already signed in to that account:
 * - an address change: otherwise whoever registered the address first keeps a link that takes the
 *   account over after its real owner chose a new password (such a link is "outdated" anyway);
 * - the confirmation of an address whose account has a password: the click proves who reads the
 *   mail, not who chose that password (as confirmBookingByLink). "Forgot password" remains.
 */
async function emailLinkRefusal(
  token: unknown,
  secret: string,
  sessionEmail: () => Promise<string | undefined>,
): Promise<"confirmation" | "change" | "outdated" | null> {
  if (typeof token !== "string") return null;
  const link = await verifyJWT<{ email?: string; updateTo?: string; iat?: number }>(token, secret);
  if (!link?.email) return null; // expired or forged: Better Auth answers
  const user = await prisma.user.findUnique({
    where: { email: link.email },
    select: {
      createdAt: true,
      emailVerified: true,
      accounts: {
        where: { providerId: "credential", password: { not: null } },
        select: { updatedAt: true },
      },
    },
  });
  if (!user) return null;
  if (link.updateTo) {
    // Asked for before this account or its present password existed: by someone else, maybe.
    // iat drops the milliseconds: when in doubt, the link is void.
    const issuedAt = (link.iat ?? 0) * 1000;
    const since = Math.max(+user.createdAt, ...user.accounts.map((a) => +a.updatedAt));
    if (issuedAt <= since) return "outdated";
  } else if (user.emailVerified || user.accounts.length === 0) {
    return null;
  }
  if ((await sessionEmail()) === link.email) return null;
  return link.updateTo ? "change" : "confirmation";
}

/** Sign-in path of a passkey: the session it opens is marked (Session.passkeySignIn). */
const PASSKEY_SIGN_IN_PATH = "/passkey/verify-authentication";

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // Link valid 1 h (Better Auth default). Templates: src/server/email-templates.ts.
    // An account without a password (made by the agency, or by a booking without an account)
    // gets a "choose your password" email instead, which for a guest booking also confirms it.
    sendResetPassword: async ({ user, url }) => {
      const [credential, unconfirmed] = await Promise.all([
        prisma.account.findFirst({
          where: { userId: user.id, providerId: "credential", password: { not: null } },
          select: { id: true },
        }),
        prisma.booking.findFirst({
          where: { userId: user.id, status: "PENDING", expiresAt: { gt: new Date() } },
          select: { id: true, reference: true },
        }),
      ]);
      const locale = localeOf(user);
      sendEmailAfterResponse({
        ...(credential
          ? resetPasswordEmail(user.email, locale, user.name, url)
          : accountSetupEmail(user.email, locale, user.name, url, unconfirmed?.reference)),
        userId: user.id,
        ...(!credential && unconfirmed && { bookingId: unconfirmed.id }),
      });
    },
    // A reset password logs out every other device (stolen session, shared computer).
    revokeSessionsOnPasswordReset: true,
    // The link reached the address: it is verified; passkeys and 2FA set up before that are
    // dropped; a booking waiting for a "choose your password" link is confirmed. Rules:
    // applyPasswordReset (src/server/password-reset.ts).
    onPasswordReset: async ({ user }) => {
      const link = hadPasswordAtReset.get(user.id);
      hadPasswordAtReset.delete(user.id);
      const confirmed = await applyPasswordReset(
        user,
        link?.had ?? true,
        new Date(),
        link?.linkSentAt,
      );
      if (confirmed.length > 0) {
        // Staff are told now that the address is proven (D39). Loaded here: the alerts module
        // reads contracts and emails, not needed by every auth call.
        const { alertStaff } = await import("@/server/staff-alerts");
        for (const id of confirmed) alertStaff("newBooking", id);
      }
      sendEmailAfterResponse({
        ...passwordChangedEmail(user.email, localeOf(user), user.name),
        userId: user.id,
      });
    },
  },
  // Active in production only (Better Auth default), per IP. Sign-in: 50 tries, then wait out the
  // 5-minute window (meeting of 2026-12-04). Generous: an agency or a
  // family shares one address. Kept in memory: each server instance counts on its own, and no
  // IP address is stored. Behind a proxy, it must set x-forwarded-for.
  rateLimit: {
    customRules: {
      "/sign-in/email": { window: 300, max: 50 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 300, max: 5 },
      "/send-verification-email": { window: 300, max: 5 },
      "/change-password": { window: 60, max: 5 },
      "/change-email": { window: 300, max: 5 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
      "/two-factor/verify-backup-code": { window: 60, max: 5 },
      "/two-factor/send-otp": { window: 300, max: 5 },
      "/two-factor/verify-otp": { window: 60, max: 5 },
      "/passkey/verify-authentication": { window: 60, max: 10 },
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
      sendEmailAfterResponse({
        ...template(user.email, localeOf(user), user.name, url),
        userId: user.id,
      });
    },
  },
  // Setup: docs/google-sign-in.md. Account linking keeps Better Auth defaults on purpose:
  // a Google login only joins an existing account whose email is already verified
  // (requireLocalEmailVerified), which blocks pre-registration account takeover.
  socialProviders: isGoogleEnabled
    ? {
        // Redirect flow only: the id_token sign-in would skip the second step.
        google: googleProviderOptions(env.GOOGLE_CLIENT_ID!, env.GOOGLE_CLIENT_SECRET!),
      }
    : {},
  user: {
    // From /account/profile. A verified address must first approve the change (link sent to it),
    // then the new address confirms itself (sendVerificationEmail above); only then is the email
    // replaced. An unverified address skips the first step. Never changed without a link.
    changeEmail: {
      enabled: true,
      sendChangeEmailConfirmation: async ({ user, newEmail, url }) => {
        sendEmailAfterResponse({
          ...changeEmailConfirmationEmail(user.email, localeOf(user), user.name, newEmail, url),
          userId: user.id,
        });
      },
    },
    additionalFields: {
      // input: false -> cannot be set from sign-up or profile updates.
      // Only server code (admin actions, seed) may grant ADMIN.
      role: { type: "string", required: false, defaultValue: "CLIENT", input: false },
      locale: { type: "string", required: false, defaultValue: "fr" },
      // Read by requireAdmin (mustSetUpTwoFactor); only the developer's action sets it.
      twoFactorOptional: { type: "boolean", required: false, defaultValue: false, input: false },
      // Test data mark (D48): only the developer's action on /developer sets it.
      isTestData: { type: "boolean", required: false, defaultValue: false, input: false },
    },
  },
  // Google access, refresh and id tokens are only needed during sign-in: the app never calls
  // Google APIs afterwards, so they are not kept (minimisation, docs/legal.md section 3).
  databaseHooks: {
    // The name typed at sign-up or through the update-user API goes into Locali emails: a plain
    // person's name only (phishing, isPlainPersonName). Google names are not checked.
    user: {
      create: {
        before: async (user, context) => {
          if (context?.path === "/sign-up/email" && !isPlainPersonName(user.name)) {
            throw new APIError("BAD_REQUEST", { message: "INVALID_NAME" });
          }
          // Placeholder addresses belong to the agency's own files (src/lib/client-email.ts).
          if (context?.path === "/sign-up/email" && !hasRealEmail(user.email)) {
            throw new APIError("BAD_REQUEST", { message: "INVALID_EMAIL" });
          }
        },
      },
      update: {
        before: async (user, context) => {
          if (context?.path !== "/update-user" || user.name === undefined) return;
          if (!isPlainPersonName(user.name)) {
            throw new APIError("BAD_REQUEST", { message: "INVALID_NAME" });
          }
          // The licence was checked against the former name: to check again, as for its number.
          const current = context.context.session?.user;
          if (current && current.name !== user.name) {
            await prisma.user.updateMany({
              where: { id: current.id },
              data: {
                licenseVerifiedAt: null,
                licenseVerifiedById: null,
                licenseVerifiedByName: null,
              },
            });
          }
        },
      },
    },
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
            sendEmailAfterResponse({
              ...passwordChangedEmail(user.email, localeOf(user), user.name),
              userId: account.userId,
            });
          }
        },
      },
    },
    // A Google sign-in with 2FA on goes through the same code step as the email sign-in
    // (socialTwoFactor below). A passkey sign-in is strong by itself (device + fingerprint or
    // PIN): its session is marked, which lets an admin into the back office without a second
    // code (requireAdmin).
    session: {
      create: {
        before: async (session, context) => {
          if (context?.path === PASSKEY_SIGN_IN_PATH) {
            return { data: { ...session, passkeySignIn: true } };
          }
        },
      },
    },
  },
  session: {
    additionalFields: {
      // Set by the session hook above only; never from the browser.
      passkeySignIn: { type: "boolean", required: false, defaultValue: false, input: false },
      // Set by the VPN sign-in only (src/lib/vpn-sign-in.ts).
      vpnSignIn: { type: "boolean", required: false, defaultValue: false, input: false },
    },
  },
  hooks: {
    // Before a reset link writes the new password: did the account have one? (onPasswordReset)
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/verify-email") {
        const refusal = await emailLinkRefusal(
          ctx.query?.token,
          ctx.context.secret,
          async () => (await getSessionFromCtx(ctx))?.user.email,
        );
        if (refusal === "outdated") throw ctx.redirect("/sign-in?link=outdated");
        if (refusal === "change") throw ctx.redirect("/sign-in?link=signIn");
        if (refusal === "confirmation") {
          // Signing in goes on to the confirmation. Not for an address change (above): nobody is
          // led to one through the sign-in page, that link is opened again by hand.
          const link = new URL(ctx.request?.url ?? "", env.BETTER_AUTH_URL);
          const next = encodeURIComponent(link.pathname + link.search);
          throw ctx.redirect(`/sign-in?link=signIn&next=${next}`);
        }
        return;
      }
      if (ctx.path !== "/reset-password") return;
      const token = (ctx.body as { token?: unknown } | undefined)?.token ?? ctx.query?.token;
      if (typeof token !== "string" || !token) return;
      const link = await ctx.context.internalAdapter.findVerificationValue(
        `reset-password:${token}`,
      );
      if (link) {
        hadPasswordAtReset.set(link.value, {
          had: await hasPassword(link.value),
          linkSentAt: link.createdAt,
        });
      }
    }),
  },
  advanced: {
    // Ids must be UUIDs: every table uses @db.Uuid.
    database: { generateId: "uuid" },
  },
  plugins: [
    // TOTP (authenticator app) + backup codes, table "TwoFactor" and User.twoFactorEnabled.
    // Required for admins in production (requireAdmin, src/server/auth.ts), optional for
    // customers. Secret and backup codes are stored encrypted with BETTER_AUTH_SECRET.
    // Second method: a 6-digit code by email, valid 5 minutes, 5 tries (stored hashed). Turned on
    // from /account/security only once a code sent there has been typed back, so an address
    // that receives nothing can never lock the account.
    twoFactor({
      issuer: "Locali",
      // An account made with Google has no password to confirm with: it turns 2FA on or off
      // with its session alone. Accounts with a password still type it.
      allowPasswordless: true,
      otpOptions: {
        period: 5,
        storeOTP: "hashed",
        sendOTP: async ({ user, otp }) => {
          sendEmailAfterResponse({
            ...twoFactorCodeEmail(user.email, localeOf(user), user.name, otp),
            userId: user.id,
          });
        },
      },
    }),
    // Passkeys (fingerprint, face, PIN of the device). Only the public key is stored.
    passkey({
      rpID: new URL(env.BETTER_AUTH_URL).hostname,
      rpName: "Locali",
      origin: env.BETTER_AUTH_URL,
    }),
    // The developer account, signed in by the VPN (no password, no second factor).
    vpnSignIn(),
    // Google sign-in with 2FA on: the code step, as after an email sign-in. /sign-in/social too,
    // in case a session ever opened there (the id_token sign-in is off: googleProviderOptions).
    socialTwoFactor((path) => path.startsWith("/callback/") || path === "/sign-in/social"),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;

/** Language of a user's emails: the `locale` additional field, set at sign-up. */
function localeOf(user: object) {
  return emailLocale((user as { locale?: unknown }).locale);
}
