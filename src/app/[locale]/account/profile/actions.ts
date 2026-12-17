"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import { requireUser } from "@/server/auth";
import { sendEmailAfterResponse } from "@/server/email";
import { accountDeletedEmail, emailLocale } from "@/server/email-templates";
import { setNewsletterOptIn } from "@/server/newsletter";
import { deleteUserAccount } from "@/server/users";

/** Bound to the wanted state in the page. The id comes from the session, never from the form. */
export async function setNewsletterAction(subscribed: boolean) {
  const { user } = await requireUser();
  await setNewsletterOptIn(user.id, subscribed, new Date());
  refresh();
}

export type DeleteAccountState = { error?: "activeBooking" | "admin" | "unknownUser" };

/** Bound to the page locale by the form (Server Actions cannot read it themselves). */
export async function deleteAccountAction(pageLocale: string): Promise<DeleteAccountState> {
  // The id comes from the session, never from the form.
  const { user } = await requireUser();
  const result = await deleteUserAccount(user.id, new Date());
  if (!result.ok) return { error: result.error };

  // Last email to this address: taken from the session, the database copy is now erased.
  sendEmailAfterResponse(accountDeletedEmail(user.email, emailLocale(user.locale), user.name));

  // The session rows are already gone; this clears the browser cookie.
  await auth.api.signOut({ headers: await headers() });
  return redirect({ href: "/account-deleted", locale: toLocale(pageLocale) });
}
