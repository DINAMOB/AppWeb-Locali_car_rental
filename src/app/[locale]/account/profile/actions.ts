"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { auth } from "@/lib/auth";
import { requireUser } from "@/server/auth";
import { deleteUserAccount } from "@/server/users";

export type DeleteAccountState = { error?: "activeBooking" | "admin" };

export async function deleteAccountAction(): Promise<DeleteAccountState> {
  // The id comes from the session, never from the form.
  const { user } = await requireUser();
  const result = await deleteUserAccount(user.id, new Date());
  if (!result.ok) return { error: result.error };

  // The session rows are already gone; this clears the browser cookie.
  await auth.api.signOut({ headers: await headers() });
  return redirect({ href: "/account-deleted", locale: await getLocale() });
}
