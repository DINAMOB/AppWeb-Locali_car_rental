"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { agencyDay } from "@/lib/driver";
import { parseDriverForm, type DriverFormError } from "@/lib/driver-form";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { requireUser } from "@/server/auth";
import { saveDriverDetails } from "@/server/users";

// Licence data never goes to a log, not even in an error message (docs/legal.md section 3).

export type DriverFormState = { error?: DriverFormError; saved?: boolean };

/** Bound in the page to `next`, where to go once saved (null: stay on the page). */
export async function saveDriverDetailsAction(
  next: string | null,
  _prev: DriverFormState,
  formData: FormData,
): Promise<DriverFormState> {
  // The id comes from the session, never from the form.
  const { user } = await requireUser();
  const input = parseDriverForm(formData, agencyDay(new Date()));
  if (!input.ok) return { error: input.error };

  await saveDriverDetails(user.id, input.value);
  // Re-checked here: the bound value comes back from the browser. Same-site paths only,
  // already carrying their locale prefix (like the sign-in ?next=), hence next/navigation.
  const destination = next && safeRedirectPath(next, "");
  if (destination) redirect(destination);
  refresh();
  return { saved: true };
}
