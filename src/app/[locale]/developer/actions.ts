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
