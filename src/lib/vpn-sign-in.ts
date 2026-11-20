import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { isVpnRequest } from "@/server/vpn";

/**
 * GET /api/auth/vpn-sign-in?next=/fr/developer — signs in the developer account without a
 * password for a request that came through the developer VPN (its WireGuard key is the proof).
 * Anyone else gets a 404. The session is marked (Session.vpnSignIn) and only works through the
 * VPN afterwards (developerAccessAllowed, src/server/roles.ts). The proxy sends here a VPN visitor
 * without a session who opens /developer or /admin.
 */
export const vpnSignIn = () =>
  ({
    id: "vpn-sign-in",
    endpoints: {
      vpnSignIn: createAuthEndpoint(
        "/vpn-sign-in",
        { method: "GET", query: z.object({ next: z.string().optional() }) },
        async (ctx) => {
          const headers = ctx.request?.headers ?? ctx.headers;
          if (!headers || !isVpnRequest(headers)) throw new APIError("NOT_FOUND");
          // The developer account: exactly one, else nothing (named by npm run make-developer).
          const developers = await prisma.user.findMany({
            where: { role: "DEVELOPER", deletedAt: null },
            select: { id: true },
            take: 2,
          });
          if (developers.length !== 1) throw new APIError("NOT_FOUND");
          const user = await ctx.context.internalAdapter.findUserById(developers[0].id);
          if (!user) throw new APIError("NOT_FOUND");
          // overrideAll: otherwise the field defaults (vpnSignIn false) win over the override.
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
            false,
            { vpnSignIn: true },
            true,
          );
          await setSessionCookie(ctx, { session, user });
          throw ctx.redirect(safeRedirectPath(ctx.query?.next, "/fr/developer"));
        },
      ),
    },
  }) satisfies BetterAuthPlugin;
