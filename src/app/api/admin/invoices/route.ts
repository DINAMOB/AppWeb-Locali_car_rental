import type { NextRequest } from "next/server";
import { createTranslator, hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import { formatCsvAmount, formatCsvDate, parseInvoiceContent, toCsv } from "@/lib/invoice";
import { agencyDateTime } from "@/lib/rental-search";
import { logAuditAfterResponse } from "@/server/audit";
import { staffHasPermission } from "@/server/auth";
import { listInvoices } from "@/server/invoices";
import { isAdmin } from "@/server/roles";
import en from "../../../../../messages/en.json";
import fr from "../../../../../messages/fr.json";

const MESSAGES = { fr, en };

/**
 * Accounting export of invoices and credit notes, staff only (anyone else gets a plain 404,
 * like the admin pages). ?from=YYYY-MM-DD&to=YYYY-MM-DD (agency dates, both included) and
 * ?locale=fr|en for the column titles. Semicolon-separated, UTF-8 with BOM, decimal comma:
 * opens as-is in a French Excel.
 */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response(null, { status: 401 });
  if (!isAdmin(session.user) || !(await staffHasPermission(session.user.id, "PAYMENTS"))) {
    return new Response(null, { status: 404 });
  }

  const params = request.nextUrl.searchParams;
  const localeParam = params.get("locale");
  const locale = hasLocale(routing.locales, localeParam) ? localeParam : routing.defaultLocale;
  const from = parseDay(params.get("from"));
  const toStart = parseDay(params.get("to"));
  if (from === null || toStart === null) return new Response(null, { status: 400 });
  // "to" is inclusive: everything before the next agency midnight.
  const to = toStart && new Date(toStart.getTime() + 86_400_000);

  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: "Invoice" });
  const invoices = await listInvoices({ from, to });
  // Buyer names leave the app in this file: who exported which period.
  logAuditAfterResponse(session.user, {
    action: "invoice.export",
    targetType: "invoices",
    details: {
      from: params.get("from") || null,
      to: params.get("to") || null,
      count: invoices.length,
    },
  });
  const rows = [
    [
      t("csv.number"),
      t("csv.kind"),
      t("csv.date"),
      t("csv.booking"),
      t("csv.customer"),
      t("csv.net"),
      t("csv.vatRate"),
      t("csv.vat"),
      t("csv.total"),
      t("csv.credits"),
      t("csv.payment"),
    ],
    // Oldest first: the accountant reads the series in order.
    ...invoices.toReversed().map((i) => {
      const content = parseInvoiceContent(i.content);
      return [
        i.number,
        t(`kind.${i.kind}`),
        formatCsvDate(i.issuedAt),
        i.booking.reference,
        content.buyer.name,
        formatCsvAmount(i.netCents),
        formatCsvAmount(i.vatRateBp), // basis points / 100 = percent: 850 -> "8,50"
        formatCsvAmount(i.vatCents),
        formatCsvAmount(i.totalCents),
        content.credits?.number ?? "",
        content.payment?.instrument ? t(`paymentMethod.${content.payment.instrument}`) : "",
      ];
    }),
  ];
  const name = `invoices${from ? `-${params.get("from")}` : ""}${to ? `-${params.get("to")}` : ""}.csv`;
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Empty -> undefined (no bound), invalid -> null (400), else agency midnight of that day. */
function parseDay(value: string | null): Date | undefined | null {
  if (!value) return undefined;
  return agencyDateTime(value, "00:00");
}
