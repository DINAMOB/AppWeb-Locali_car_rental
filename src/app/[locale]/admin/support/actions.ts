"use server";

import { refresh } from "next/cache";
import { parseProblemReport, type ProblemReportError } from "@/lib/problem-report";
import { requireAdmin } from "@/server/auth";
import { sendEmailsAfterResponse } from "@/server/email";
import { emailLocale, problemReportedEmail } from "@/server/email-templates";
import { createProblemReport, listDeveloperContacts } from "@/server/problem-reports";

export type ReportState = { error?: ProblemReportError; done?: boolean };

/** Any staff member reports a problem; every developer account is told by email. */
export async function reportProblemAction(
  _prev: ReportState,
  formData: FormData,
): Promise<ReportState> {
  const { user } = await requireAdmin();
  const parsed = parseProblemReport(formData);
  if (!parsed.ok) return { error: parsed.error };
  await createProblemReport(user, parsed.value);
  const developers = await listDeveloperContacts();
  sendEmailsAfterResponse(
    developers.map((d) =>
      problemReportedEmail(d.email, emailLocale(d.locale), {
        reporterName: user.name,
        ...parsed.value,
      }),
    ),
  );
  refresh();
  return { done: true };
}
