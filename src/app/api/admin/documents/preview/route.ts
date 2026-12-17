import type { NextRequest } from "next/server";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import { parseTemplateForm } from "@/lib/document-template";
import { env } from "@/lib/env";
import { staffRouteAllowed } from "@/server/auth";
import { renderSamplePdf } from "@/server/pdf/render";
import { pdfResponse } from "@/server/pdf/response";

const KINDS = ["contract", "invoice", "terms"] as const;

/**
 * Preview of a template draft on a fictitious document (/admin/documents, LEGAL, D61): the
 * editor's form posted to a new tab, nothing saved, no customer data. Same-origin posts only
 * (the session cookie would otherwise let another site render PDFs in the staff's name).
 */
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== new URL(env.BETTER_AUTH_URL).origin) {
    return new Response(null, { status: 403 });
  }
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !(await staffRouteAllowed(session, ["LEGAL"]))) {
    return new Response(null, { status: 404 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response(null, { status: 400 });
  }
  const kind = KINDS.find((k) => k === form.get("kind"));
  const asked = form.get("previewLocale");
  const locale = hasLocale(routing.locales, asked) ? asked : routing.defaultLocale;
  const parsed = parseTemplateForm(form);
  if (!kind || !parsed.ok) return new Response(null, { status: 400 });
  return pdfResponse(await renderSamplePdf(kind, parsed.content, locale), false);
}
