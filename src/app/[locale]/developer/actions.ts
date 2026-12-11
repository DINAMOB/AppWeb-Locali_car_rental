"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { isProblemStatus } from "@/lib/problem-report";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireDeveloper } from "@/server/auth";
import { sendEmailAfterResponse } from "@/server/email";
import { emailLocale, problemFixedEmail } from "@/server/email-templates";
import { setProblemStatus } from "@/server/problem-reports";
import { setMaintenance } from "@/server/site-settings";
import { purgeConfirmed } from "@/lib/test-data";
import {
  previewBookingPurge,
  previewUserPurge,
  previewVehiclePurge,
  purgeTestBooking,
  purgeTestUser,
  purgeTestVehicle,
  setBookingTestData,
  setUserTestData,
  setVehicleTestData,
} from "@/server/test-data";

/** Status and answer of one report; the reporter is told once it is fixed. Developers only. */
export async function setProblemStatusAction(reportId: string, formData: FormData): Promise<void> {
  await requireDeveloper();
  const status = formData.get("status");
  if (!z.uuid().safeParse(reportId).success || !isProblemStatus(status)) return;
  const note =
    String(formData.get("devNote") ?? "")
      .trim()
      .slice(0, 1000) || null;
  const report = await setProblemStatus(reportId, status, note, new Date());
  const reporter = report?.reporter;
  if (report?.newlyFixed && reporter && !reporter.deletedAt) {
    sendEmailAfterResponse(
      problemFixedEmail(reporter.email, emailLocale(reporter.locale), reporter.name, {
        description: report.description,
        devNote: note,
      }),
    );
  }
  refresh();
}

/** Developers only: puts the public site in maintenance, or opens it again. */
export async function setMaintenanceAction(pageLocale: string, formData: FormData): Promise<void> {
  const { user } = await requireDeveloper();
  await setMaintenance(user, formData.get("on") === "true", new Date());
  redirect({ href: "/developer", locale: toLocale(pageLocale) });
}

const testTarget = z.object({ kind: z.enum(["user", "vehicle", "booking"]), id: z.uuid() });

/** Back to the test data search, with the outcome to show (D48). */
function backToTestData(pageLocale: string, q: string, outcome: string): never {
  const query = new URLSearchParams({ q, testData: outcome });
  return redirect({ href: `/developer?${query}#test-data`, locale: toLocale(pageLocale) });
}

/** Developers only: marks a customer, a car or one booking as test data, or removes the mark (D48). */
export async function setTestDataAction(
  pageLocale: string,
  kind: string,
  id: string,
  formData: FormData,
): Promise<void> {
  const { user } = await requireDeveloper();
  const target = testTarget.safeParse({ kind, id });
  const q = String(formData.get("q") ?? "").slice(0, 100);
  if (!target.success) backToTestData(pageLocale, q, "unknown");
  const on = formData.get("on") === "true";
  const actor = { id: user.id, name: user.name };
  const mark = { user: setUserTestData, vehicle: setVehicleTestData, booking: setBookingTestData };
  const ok = await mark[target.data.kind](actor, target.data.id, on);
  backToTestData(pageLocale, q, ok ? (on ? "marked" : "unmarked") : "unknown");
}

/**
 * Developers only: deletes a customer, a car or one booking marked as test data, with everything
 * linked, invoices and contracts included (D48). The name, plate or reference must be typed again.
 */
export async function purgeTestDataAction(
  pageLocale: string,
  kind: string,
  id: string,
  formData: FormData,
): Promise<void> {
  const { user } = await requireDeveloper();
  const target = testTarget.safeParse({ kind, id });
  const q = String(formData.get("q") ?? "").slice(0, 100);
  if (!target.success) backToTestData(pageLocale, q, "unknown");
  const previews = {
    user: previewUserPurge,
    vehicle: previewVehiclePurge,
    booking: previewBookingPurge,
  };
  const preview = await previews[target.data.kind](target.data.id);
  if (!preview.ok) backToTestData(pageLocale, q, preview.error);
  if (!purgeConfirmed(String(formData.get("confirm") ?? ""), preview.label))
    backToTestData(pageLocale, q, "confirmMismatch");
  const actor = { id: user.id, name: user.name };
  const purges = { user: purgeTestUser, vehicle: purgeTestVehicle, booking: purgeTestBooking };
  const result = await purges[target.data.kind](actor, target.data.id);
  backToTestData(pageLocale, q, result.ok ? "purged" : result.error);
}
