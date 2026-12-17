import type { NextRequest } from "next/server";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import { parseDocumentTemplate } from "@/lib/document-template";
import { staffRouteAllowed } from "@/server/auth";
import { getDocumentTemplateVersion } from "@/server/document-templates";
import { renderSamplePdf } from "@/server/pdf/render";
import { pdfResponse } from "@/server/pdf/response";

const KINDS = ["contract", "invoice", "terms"] as const;

/**
 * A published template version on a fictitious document (/admin/documents history, LEGAL,
 * D61): ?kind=contract|invoice|terms, ?locale=fr|en. No customer data.
 */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/documents/template/[version]">,
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session || !(await staffRouteAllowed(session, ["LEGAL"]))) {
    return new Response(null, { status: 404 });
  }
  const { version } = await ctx.params;
  const params = request.nextUrl.searchParams;
  const kind = KINDS.find((k) => k === params.get("kind")) ?? "contract";
  const asked = params.get("locale");
  const locale = hasLocale(routing.locales, asked) ? asked : routing.defaultLocale;
  const number = /^\d{1,9}$/.test(version) ? Number(version) : null;
  const row = number === null ? null : await getDocumentTemplateVersion(number);
  const content = row && parseDocumentTemplate(row.content);
  if (!content) return new Response(null, { status: 404 });
  return pdfResponse(await renderSamplePdf(kind, content, locale), false);
}
