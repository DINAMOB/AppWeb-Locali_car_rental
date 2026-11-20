// Problems staff report to the developer. Staff write them in /admin/support; the developer, a
// separate account with no access to the site's data, answers them in /developer. Pure: forms and tests.

export const PROBLEM_STATUSES = ["NEW", "IN_PROGRESS", "FIXED"] as const;
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];

export const PROBLEM_DESCRIPTION = { min: 10, max: 2000 } as const;
const MAX_PAGE = 300;
const MAX_CONTEXT = 300;

export type ProblemReportError = "descriptionTooShort";

/** A path of this site, never a full URL to elsewhere; anything else becomes "/". */
export function safePagePath(value: unknown): string {
  const path = String(value ?? "").trim();
  return /^\/(?!\/)\S*$/.test(path) ? path.slice(0, MAX_PAGE) : "/";
}

/** The report form: what went wrong (required), the page it was on, the screen and browser. */
export function parseProblemReport(
  formData: FormData,
):
  | { ok: true; value: { page: string; description: string; context: string | null } }
  | { ok: false; error: ProblemReportError } {
  const description = String(formData.get("description") ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, PROBLEM_DESCRIPTION.max);
  if (description.length < PROBLEM_DESCRIPTION.min) {
    return { ok: false, error: "descriptionTooShort" };
  }
  const context =
    String(formData.get("context") ?? "")
      .trim()
      .slice(0, MAX_CONTEXT) || null;
  return { ok: true, value: { page: safePagePath(formData.get("page")), description, context } };
}

export const isProblemStatus = (v: unknown): v is ProblemStatus =>
  (PROBLEM_STATUSES as readonly unknown[]).includes(v);
