"use server";

import { refresh } from "next/cache";
import { checkUnsubscribeLink, unsubscribe } from "@/server/newsletter";

/** Bound to the link's values in the page: no session here, the signature is the proof. */
export async function unsubscribeAction(userId: string, token: string) {
  if (!checkUnsubscribeLink(userId, token)) return;
  await unsubscribe(userId);
  refresh();
}
