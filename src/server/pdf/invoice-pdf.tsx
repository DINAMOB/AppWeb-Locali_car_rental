import "server-only";
import { Document, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import { hasRealEmail } from "@/lib/client-email";
import { PDF_ACCENTS, type DocumentTemplateContent } from "@/lib/document-template";
import type { InvoiceContent } from "@/lib/invoice";
import { PdfPage } from "./layout";
import { PDF_COLORS, styles } from "./styles";
import { pdfFormatter, pdfText, pdfTranslator } from "./text";

/** Column widths of the lines table (description, quantity, unit net, unit, VAT, net, total). */
const COLUMNS = ["34%", "10%", "10%", "10%", "8%", "14%", "14%"] as const;

/**
 * An invoice or credit note as a PDF, in the order of the web page (invoice-document.tsx), from
 * the content frozen at issue only. The template's invoice texts (D61) come before the parties
 * and after the mentions: presentation only, taken from the version in force at issue.
 */
export function InvoicePdf({
  content,
  template,
  locale,
  sample = false,
}: {
  content: InvoiceContent;
  template: DocumentTemplateContent;
  locale: Locale;
  sample?: boolean;
}) {
  const t = pdfTranslator(locale, "Invoice");
  const f = pdfFormatter(locale);
  const accent = PDF_ACCENTS[template.accent];
  const date = (iso: string) => f.dateLong(new Date(iso));
  const rate = f.percent(content.vatRateBp / 10_000);
  const { seller, buyer, vehicle, booking } = content;
  const credit = content.kind === "CREDIT_NOTE";
  const intro = template.invoiceIntro[locale].trim();
  const closing = template.invoiceClosing[locale].trim();
  const field = (label: string, value: string | null) => (
    <Text>
      <Text style={styles.muted}>{t("fieldLabel", { label })} </Text>
      {value === null ? (
        <Text style={styles.danger}>{t("toComplete")}</Text>
      ) : (
        <Text>{pdfText(value)}</Text>
      )}
    </Text>
  );
  const describe = (line: InvoiceContent["lines"][number]) =>
    line.kind === "DISCOUNT"
      ? t("discountLine", { percent: line.percent ?? 0 })
      : line.kind === "DELIVERY"
        ? line.km == null
          ? t("deliveryLine")
          : t("deliveryLineKm", { km: line.km })
        : line.kind === "OPTION"
          ? t("optionLine", { name: pdfText(line.name ?? "") })
          : line.kind === "LATE_RETURN"
            ? t("lateReturnLine", { units: line.units ?? 0 })
            : line.kind === "FUEL"
              ? t("fuelLine", { units: line.units ?? 0 })
              : t("line", {
                  vehicle: pdfText(`${vehicle.brand} ${vehicle.model}`),
                  plate: vehicle.plate,
                  start: f.dateTime(new Date(booking.startAt)),
                  end: f.dateTime(new Date(booking.endAt)),
                });

  return (
    <Document title={`${t(`kind.${content.kind}`)} ${content.number}`} language={locale}>
      <PdfPage template={template} locale={locale} number={content.number} sample={sample}>
        <View style={[styles.columns, { marginBottom: 12 }]}>
          <View style={styles.column}>
            <Text style={[styles.title, { color: accent.text }]}>{t(`kind.${content.kind}`)}</Text>
            <Text>{t("number", { number: content.number })}</Text>
            <Text>{t("issuedOn", { date: date(content.issuedAt) })}</Text>
            <Text style={[styles.muted, styles.small]}>
              {t("booking", { reference: booking.reference })}
            </Text>
          </View>
          {content.credits && (
            <View style={styles.column}>
              <Text style={[styles.note, { borderLeftColor: accent.rule }]}>
                {t("credits", {
                  number: content.credits.number,
                  date: date(content.credits.issuedAt),
                })}
              </Text>
            </View>
          )}
        </View>

        {intro && <Text style={styles.paragraph}>{pdfText(intro)}</Text>}

        <View style={[styles.columns, { marginBottom: 14 }]}>
          <View style={styles.column}>
            <Text style={[styles.sectionTitle, { color: accent.text }]}>{t("seller")}</Text>
            {field(t("companyName"), seller.name)}
            {field(t("sellerFields.legalForm"), seller.legalForm)}
            {field(t("address"), seller.address)}
            {field(t("sellerFields.registration"), seller.registration)}
            {field(t("sellerFields.vatNumber"), seller.vatNumber)}
            {field(t("sellerFields.email"), seller.email)}
            {field(t("sellerFields.phone"), seller.phone)}
          </View>
          <View style={styles.column}>
            <Text style={[styles.sectionTitle, { color: accent.text }]}>{t("buyer")}</Text>
            <Text style={styles.strong}>{pdfText(buyer.name)}</Text>
            {buyer.address && <Text>{pdfText(buyer.address)}</Text>}
            {buyer.vatNumber && <Text>{t("buyerVat", { number: buyer.vatNumber })}</Text>}
            {hasRealEmail(buyer.email) && <Text>{buyer.email}</Text>}
            {content.order && (
              <>
                <Text style={styles.strong}>
                  {t("orderNumber", { number: content.order.number })}
                </Text>
                <Text>{t("orderDriver", { name: pdfText(content.order.driver) })}</Text>
                {content.order.plate && (
                  <Text>{t("orderPlate", { plate: content.order.plate })}</Text>
                )}
                {content.order.repairOrder && (
                  <Text>{t("orderRepair", { number: pdfText(content.order.repairOrder) })}</Text>
                )}
              </>
            )}
          </View>
        </View>

        <View style={[styles.row, { borderBottomColor: PDF_COLORS.ink }]}>
          {[
            t("columns.description"),
            t("columns.quantity"),
            t("columns.unitNet"),
            t("columns.unitPrice"),
            t("columns.vatRate"),
            t("columns.net"),
            t("columns.total"),
          ].map((label, i) => (
            <Cell key={i} index={i} bold>
              {label}
            </Cell>
          ))}
        </View>
        {content.lines.map((line, i) => (
          <View key={i} style={styles.row} wrap={false}>
            <Cell index={0}>{describe(line)}</Cell>
            <Cell index={1}>
              {line.flat
                ? t("flat")
                : line.kind === "RENTAL" || line.kind === "OPTION"
                  ? t("days", { count: line.quantity })
                  : ""}
            </Cell>
            <Cell index={2}>{f.money(line.unitNetCents)}</Cell>
            <Cell index={3}>{f.money(line.unitPriceCents)}</Cell>
            <Cell index={4}>{rate}</Cell>
            <Cell index={5}>{f.money(line.netCents)}</Cell>
            <Cell index={6}>{f.money(line.totalCents)}</Cell>
          </View>
        ))}

        <View style={{ marginLeft: "auto", width: 220, marginTop: 10 }} wrap={false}>
          <Total label={t("totals.net")} value={f.money(content.netCents)} />
          <Total label={t("totals.vat", { rate })} value={f.money(content.vatCents)} />
          <Total
            label={t(credit ? "totals.totalCredit" : "totals.total")}
            value={f.money(content.totalCents)}
            strong
          />
        </View>

        <View style={{ marginTop: 16 }} wrap={false}>
          {content.payment && (
            <Text>
              {content.payment.method === "ONLINE"
                ? t("paidOnline", { date: date(content.payment.paidAt) })
                : content.payment.instrument
                  ? t("paidAtCounterWith", {
                      date: date(content.payment.paidAt),
                      method: t(`paymentMethod.${content.payment.instrument}`),
                    })
                  : t("paidAtCounter", { date: date(content.payment.paidAt) })}
            </Text>
          )}
          {content.order && !credit && <Text>{t("payOnInvoice")}</Text>}
          {!content.payment && !content.order && !credit && <Text>{t("balanceDue")}</Text>}
          <Text style={[styles.muted, styles.small]}>{t("mentions.service")}</Text>
          <Text style={[styles.muted, styles.small]}>{t("mentions.vat", { rate })}</Text>
        </View>

        {closing && <Text style={[styles.paragraph, { marginTop: 12 }]}>{pdfText(closing)}</Text>}
      </PdfPage>
    </Document>
  );
}

function Cell({ index, bold, children }: { index: number; bold?: boolean; children: ReactNode }) {
  return (
    <Text
      style={{
        width: COLUMNS[index],
        paddingRight: index === COLUMNS.length - 1 ? 0 : 4,
        textAlign: index === 0 ? "left" : "right",
        fontSize: 8,
        ...(bold ? { fontWeight: 600 } : {}),
      }}
    >
      {children}
    </Text>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View
      style={[
        { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
        strong ? { borderTopWidth: 0.5, borderTopColor: PDF_COLORS.ink, fontWeight: 600 } : {},
      ]}
    >
      <Text>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}
