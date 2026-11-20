import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import {
  developerAccessAllowed,
  effectivePermissions,
  hasAllRights,
  hasPermission,
  isAdmin,
  isDeveloper,
  mustSetUpTwoFactor,
  type AdminPermission,
} from "./roles";
import { isVpnRequest, vpnConfigured } from "./vpn";

type SessionLike = {
  user: { role?: string | null };
  session: { vpnSignIn?: unknown };
};

/** A developer session outside the VPN (or not opened by it) is worth nothing. Others: true. */
async function developerSessionOk(session: SessionLike): Promise<boolean> {
  if (!isDeveloper(session.user)) return true;
  return developerAccessAllowed({
    vpnConfigured: vpnConfigured(),
    vpnRequest: isVpnRequest(await headers()),
    vpnSession: session.session.vpnSignIn === true,
    isProduction: env.NODE_ENV === "production",
  });
}

// One session lookup per request, however many components ask for it.
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** Call at the top of every page, layout and Server Action that needs a signed-in user. */
export async function requireUser() {
  const session = await getSession();
  if (!session) return redirect({ href: "/sign-in", locale: await getLocale() });
  return session;
}

/**
 * Grade and rights read from the database on each request (not from the session cookie), so a
 * right the owner removes is gone at the next click. One query per request.
 */
/** Grade and rights in force: those of the staff role when the admin has one (effectivePermissions). */
const getStaffAccess = cache(async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, adminPermissions: true, staffRole: { select: { permissions: true } } },
  });
  return user && { role: user.role, adminPermissions: effectivePermissions(user) };
});

/**
 * Same as requireUser, plus a staff grade (ADMIN or OWNER) and, when given, the right to use
 * `permission`'s area. Anyone else gets a 404 so the area stays hidden. Without `permission`:
 * pages every staff member may see (dashboard, help).
 * In production an admin without two-factor authentication is sent to set it up first.
 */
export async function requireAdmin(permission?: AdminPermission) {
  const session = await requireUser();
  if (!isAdmin(session.user) || !(await developerSessionOk(session))) notFound();
  const passkey = session.session.passkeySignIn === true;
  if (mustSetUpTwoFactor(session.user, env.NODE_ENV === "production", passkey)) {
    return redirect({ href: "/account/security?required=1", locale: await getLocale() });
  }
  if (permission) {
    const access = await getStaffAccess(session.user.id);
    if (!access || !hasPermission(access, permission)) notFound();
  }
  return session;
}

/**
 * The developer space (/developer): the developer account only, through the VPN (Caddy also
 * answers 404 outside it). Staff get a 404 here.
 */
export async function requireDeveloper() {
  const session = await requireUser();
  if (!isDeveloper(session.user) || !(await developerSessionOk(session))) notFound();
  return session;
}

/** The owner (and the developer, who has every right): naming staff and granting their rights. */
export async function requireOwner() {
  const session = await requireAdmin();
  if (!hasAllRights(session.user)) notFound();
  return session;
}

/** For Route Handlers, which read the session from the request themselves. */
export async function staffHasPermission(userId: string, permission: AdminPermission) {
  const access = await getStaffAccess(userId);
  return !!access && hasPermission(access, permission);
}

/**
 * Route Handlers serving staff files (photos, invoice export): the same rule as requireAdmin,
 * two-factor included in production, and at least one of `permissions`.
 */
export async function staffRouteAllowed(
  session: {
    user: { id: string; role?: string | null; twoFactorEnabled?: boolean | null };
    session: { passkeySignIn?: unknown; vpnSignIn?: unknown };
  } | null,
  permissions: AdminPermission[],
): Promise<boolean> {
  if (!session || !isAdmin(session.user) || !(await developerSessionOk(session))) return false;
  const passkey = session.session.passkeySignIn === true;
  if (mustSetUpTwoFactor(session.user, env.NODE_ENV === "production", passkey)) return false;
  const access = await getStaffAccess(session.user.id);
  return !!access && permissions.some((p) => hasPermission(access, p));
}

/** What the signed-in staff member may open, for the back-office navigation. */
export async function getAdminAccess() {
  const session = await requireAdmin();
  const access = await getStaffAccess(session.user.id);
  return {
    owner: hasAllRights(session.user),
    can: (permission: AdminPermission) => !!access && hasPermission(access, permission),
  };
}
