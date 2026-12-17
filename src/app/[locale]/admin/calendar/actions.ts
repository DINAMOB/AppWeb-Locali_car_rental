"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { AdminFormState } from "@/lib/admin-action";
import { readCalendarEmail, readCalendarRole } from "@/lib/calendar-access";
import { requireAdmin, requireOwner } from "@/server/auth";
import type { CalendarRole } from "@/server/google-calendar";
import {
  cancelCalendarRequest,
  grantCalendarAccess,
  grantCalendarRequest,
  refuseCalendarRequest,
  requestCalendarAccess,
  withdrawCalendarAccess,
} from "@/server/calendar-access";

// The fleet calendar in staff's own Google Calendar (D43). Any staff member asks; only the owner
// shares or withdraws (the calendar holds every booking of the fleet).

export async function requestCalendarAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireAdmin();
  const email = readCalendarEmail(formData.get("email"));
  if (!email) return { error: "invalidEmail" };
  await requestCalendarAccess(user, email);
  refresh();
  return { done: true };
}

export async function cancelCalendarRequestAction(): Promise<AdminFormState> {
  const { user } = await requireAdmin();
  await cancelCalendarRequest(user.id);
  refresh();
  return { done: true };
}

/** Owner: shares with a request's address, or with one typed on the page. */
export async function shareCalendarAction(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { user } = await requireOwner();
  const email = readCalendarEmail(formData.get("email"));
  if (!email) return { error: "invalidEmail" };
  const error = await grantCalendarAccess(user, email, readCalendarRole(formData.get("role")));
  if (error) return { error };
  refresh();
  return { done: true };
}

/** Arguments bound in the page are not encrypted: an id that is not a uuid never reaches Postgres. */
const isId = (v: unknown): v is string => z.uuid().safeParse(v).success;

export async function refuseCalendarRequestAction(requestId: string): Promise<AdminFormState> {
  const { user } = await requireOwner();
  if (!isId(requestId)) return { error: "invalidForm" };
  const error = await refuseCalendarRequest(user, requestId);
  refresh();
  return error ? { error } : { done: true };
}

export async function unshareCalendarAction(ruleId: string): Promise<AdminFormState> {
  const { user } = await requireOwner();
  const error = await withdrawCalendarAccess(user, ruleId);
  if (error) return { error };
  refresh();
  return { done: true };
}

export async function acceptCalendarRequestAction(
  requestId: string,
  role: CalendarRole,
): Promise<AdminFormState> {
  const { user } = await requireOwner();
  if (!isId(requestId)) return { error: "invalidForm" };
  const error = await grantCalendarRequest(user, requestId, readCalendarRole(role));
  if (error) return { error };
  refresh();
  return { done: true };
}
