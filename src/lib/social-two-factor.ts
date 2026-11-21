import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { prisma } from "@/lib/prisma";
import { safeRedirectPath } from "@/lib/safe-redirect";

/**
 * Google sign-in with two-step verification on: the same second step as the email sign-in. The
 * twoFactor plugin only checks the email sign-in, so a Google session would skip the code. Here,
 * after Google came back, the fresh session is dropped and the browser gets the same pending
 * "two_factor" cookie the plugin sets, then lands on /two-factor, whose code check (app, email
 * or backup code) opens the real session and goes on to where Google was heading.
 * Mirrors the after hook of better-auth/plugins/two-factor (cookie name, verification rows).
 */
const TWO_FACTOR_COOKIE = "two_factor";
const PENDING_SECONDS = 600; // the plugin's default twoFactorCookieMaxAge

export const socialTwoFactor = (paths: (path: string) => boolean) =>
  ({
    id: "social-two-factor",
    hooks: {
      after: [
        {
          matcher: (context) => paths(context.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const data = ctx.context.newSession;
            if (!data?.user.twoFactorEnabled) return;

            // Where the sign-in was heading (the redirect the callback answered with).
            const returned = ctx.context.returned as { headers?: Headers } | undefined;
            const heading = returned?.headers?.get?.("location") ?? null;
            const target = heading ? new URL(heading, "http://same.invalid") : null;
            const path = safeRedirectPath(
              target && target.origin === "http://same.invalid"
                ? target.pathname + target.search
                : heading,
              "/fr/account",
            );
            const locale = /^\/(fr|en)(\/|$)/.exec(path)?.[1] ?? "fr";

            deleteSessionCookie(ctx, true);
            await ctx.context.internalAdapter.deleteSession(data.session.token);
            ctx.context.setNewSession(null);

            const identifier = `2fa-${generateRandomString(20)}`;
            const expiresAt = new Date(Date.now() + PENDING_SECONDS * 1000);
            await ctx.context.internalAdapter.createVerificationValue({
              value: data.user.id,
              identifier,
              expiresAt,
            });
            await ctx.context.internalAdapter.createVerificationValue({
              value: "0",
              identifier: `2fa-attempts-${identifier}`,
              expiresAt,
            });
            const cookie = ctx.context.createAuthCookie(TWO_FACTOR_COOKIE, {
              maxAge: PENDING_SECONDS,
            });
            await ctx.setSignedCookie(
              cookie.name,
              identifier,
              ctx.context.secret,
              cookie.attributes,
            );

            // Email codes only when no authenticator app is set up (as twoFactorPath does).
            const app = await prisma.twoFactor.count({
              where: { userId: data.user.id, verified: true },
            });
            const method = app > 0 ? "" : "&method=email";
            throw ctx.redirect(`/${locale}/two-factor?next=${encodeURIComponent(path)}${method}`);
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
