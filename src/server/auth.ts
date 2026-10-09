import "server-only";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { cache } from "react";
import { redirect } from "@/i18n/navigation";
import { auth } from "@/lib/auth";
import { isAdmin } from "./roles";

// One session lookup per request, however many components ask for it.
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** Call at the top of every page, layout and Server Action that needs a signed-in user. */
export async function requireUser() {
  const session = await getSession();
  if (!session) return redirect({ href: "/sign-in", locale: await getLocale() });
  return session;
}

/** Same as requireUser, plus ADMIN role. Non-admins get a 404 so the area stays hidden. */
export async function requireAdmin() {
  const session = await requireUser();
  if (!isAdmin(session.user)) notFound();
  return session;
}
