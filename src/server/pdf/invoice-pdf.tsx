import "server-only";
import { Document, Image, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import { hasRealEmail } from "@/lib/client-email";
import type { DocumentTemplateContent } from "@/lib/document-template";
import type { InvoiceContent } from "@/lib/invoice";
import { logo, PdfPage } from "./layout";
import { PDF_COLORS, styles } from "./styles";
import { pdfFormatter, pdfText, pdfTranslator } from "./text";

/** Column widths of the lines table (description, quantity, unit price excl. VAT, VAT, net). */
const COLUMNS = ["50%", "10%", "16%", "10%", "14%"] as const;

/**
 * An invoice or credit note as a PDF, from the content frozen at issue only. Layout of the
 * owner's model (2026-12-24): title and dates beside the logo, the two parties, the partner's
 * order references, a dark-headed table in amounts excluding VAT, the totals, the payment terms,
 * and the bank details when the invoice is still to pay. The template's invoice texts (D61) come
 * after the dates and after the terms.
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
  const date = (iso: string) => f.dateLong(new Date(iso));
  const rate = f.percent(content.vatRateBp / 10_000);
  const { seller, buyer, vehicle, booking, order, bank } = content;
  const credit = content.kind === "CREDIT_NOTE";
  const intro = template.invoiceIntro[locale].trim();
  const closing = template.invoiceClosing[locale].trim();
  const missing = <Text style={styles.danger}>{t("toComplete")}</Text>;
  const value = (v: string | null) => (v === null ? missing : <Text>{pdfText(v)}</Text>);

  const describe = (line: InvoiceContent["lines"][number]): { title: string; detail?: string } => {
    if (line.kind === "RENTAL") {
      const title = t("rentalTitle", { vehicle: pdfText(`${vehicle.brand} ${vehicle.model}`) });
      // The partner's references, raw: they say what they are (OR…, plate, CAP…).
      if (order) {
        return {
          title,
          detail: [order.repairOrder, order.plate, order.number]
            .filter(Boolean)
            .map((v) => pdfText(v!))
            .join(" - "),
        };
      }
      return {
        title,
        detail: t("rentalPeriod", {
          plate: vehicle.plate,
          start: f.dateTime(new Date(booking.startAt)),
          end: f.dateTime(new Date(booking.endAt)),
        }),
      };
    }
    if (line.kind === "DISCOUNT")
      return { title: t("discountLine", { percent: line.percent ?? 0 }) };
    if (line.kind === "DELIVERY")
      return {
        title: line.km == null ? t("deliveryLine") : t("deliveryLineKm", { km: line.km }),
      };
    if (line.kind === "OPTION")
      return { title: t("optionLine", { name: pdfText(line.name ?? "") }) };
    if (line.kind === "LATE_RETURN")
      return { title: t("lateReturnLine", { units: line.units ?? 0 }) };
    return { title: t("fuelLine", { units: line.units ?? 0 }) };
  };
  const quantity = (line: InvoiceContent["lines"][number]) =>
    line.flat
      ? t("flat")
      : line.kind === "RENTAL" || line.kind === "OPTION"
        ? t("days", { count: line.quantity })
        : String(line.quantity);

  return (
    <Document title={`${t(`kind.${content.kind}`)} ${content.number}`} language={locale}>
      <PdfPage
        template={template}
        locale={locale}
        number={content.number}
        sample={sample}
        header={false}
      >
        {/* Title and dates, the logo on the right. */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 16 }}>
          <View>
            <Text style={{ fontSize: 26, fontWeight: 700, marginBottom: 12 }}>
              {t(`kind.${content.kind}`)}
            </Text>
            <Meta label={t(credit ? "meta.creditNumber" : "meta.number")} value={content.number} />
            <Meta label={t("meta.issued")} value={f.dateShort(new Date(content.issuedAt))} />
            {content.dueAt && (
              <Meta label={t("meta.due")} value={f.dateShort(new Date(content.dueAt))} />
            )}
            <Meta label={t("meta.booking")} value={booking.reference} />
          </View>
          {template.logo !== "none" && (
            // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML img.
            <Image style={{ height: 40 }} src={logo("logo.png")} />
          )}
        </View>

        {content.credits && (
          <Text style={[styles.paragraph, styles.strong]}>
            {t("credits", { number: content.credits.number, date: date(content.credits.issuedAt) })}
          </Text>
        )}
        {intro && <Text style={styles.paragraph}>{pdfText(intro)}</Text>}

        {/* The two parties. */}
        <View style={[styles.columns, { marginBottom: 14, fontSize: 8.5 }]}>
          <View style={[styles.column, { gap: 2 }]}>
            <Text style={[styles.strong, { fontSize: 10, marginBottom: 4 }]}>
              {seller.name === null ? missing : pdfText(seller.name)}
            </Text>
            {value(seller.address)}
            {seller.email && <Text>{seller.email}</Text>}
            {seller.phone && <Text>{pdfText(seller.phone)}</Text>}
            {value(seller.registration)}
            {seller.vatNumber && (
              <Text>{t("buyerVat", { number: pdfText(seller.vatNumber) })}</Text>
            )}
          </View>
          <View style={[styles.column, { gap: 2 }]}>
            <Text style={[styles.strong, { fontSize: 10, marginBottom: 4 }]}>
              {pdfText(buyer.name)}
            </Text>
            {buyer.address && <Text>{pdfText(buyer.address)}</Text>}
            {hasRealEmail(buyer.email) && <Text>{buyer.email}</Text>}
            {buyer.vatNumber && <Text>{t("buyerVat", { number: pdfText(buyer.vatNumber) })}</Text>}
          </View>
        </View>

        {/* The partner's references (D40), as on its order form. */}
        {order && (
          <View style={{ marginBottom: 12, gap: 3, fontSize: 8.5 }}>
            {order.repairOrder && (
              <Text>{t("orderBlock.repairOrder", { number: pdfText(order.repairOrder) })}</Text>
            )}
            {order.plate && <Text>{t("orderBlock.plate", { plate: order.plate })}</Text>}
            {order.number && (
              <Text>{t("orderBlock.order", { number: pdfText(order.number) })}</Text>
            )}
            <Text>{t("orderBlock.driver", { name: pdfText(order.driver) })}</Text>
          </View>
        )}

        <View
          style={{
            flexDirection: "row",
            backgroundColor: PDF_COLORS.ink,
            color: "#FFFFFF",
            paddingVertical: 6,
            paddingHorizontal: 8,
          }}
        >
          {[
            t("table.description"),
            t("table.quantity"),
            t("table.unitNet"),
            t("table.vatRate"),
            t("table.net"),
          ].map((label, i) => (
            <Cell key={i} index={i} bold>
              {label}
            </Cell>
          ))}
        </View>
        {content.lines.map((line, i) => {
          const d = describe(line);
          return (
            <View
              key={i}
              wrap={false}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: 8,
                paddingHorizontal: 8,
                borderBottomWidth: 0.5,
                borderBottomColor: PDF_COLORS.rule,
              }}
            >
              <View style={{ width: COLUMNS[0], paddingRight: 4 }}>
                <Text style={{ fontSize: 8.5 }}>{d.title}</Text>
                {d.detail && (
                  <Text style={[styles.muted, { fontSize: 8, marginTop: 2 }]}>{d.detail}</Text>
                )}
              </View>
              <Cell index={1}>{quantity(line)}</Cell>
              <Cell index={2}>{f.money(line.unitNetCents)}</Cell>
              <Cell index={3}>{rate}</Cell>
              <Cell index={4}>{f.money(line.netCents)}</Cell>
            </View>
          );
        })}

        <View style={{ marginLeft: "auto", width: 250, marginTop: 6 }} wrap={false}>
          <Total label={t("totalsNew.net")} value={f.money(content.netCents)} />
          <Total label={t("totalsNew.vat")} value={f.money(content.vatCents)} />
          <Total
            label={t(credit ? "totalsNew.totalCredit" : "totalsNew.total")}
            value={f.money(content.totalCents)}
            strong
          />
        </View>

        <View style={{ marginTop: 14, gap: 4, fontSize: 8.5 }} wrap={false}>
          <Text>{t("terms.transaction")}</Text>
          <Text>{t("terms.vatOnReceipts")}</Text>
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
          {order && !credit && <Text>{t("payOnInvoice")}</Text>}
          {!content.payment && !order && !credit && <Text>{t("balanceDue")}</Text>}
          {/* Between professionals (the after-sales partner): mandatory terms, art. L441-10. */}
          {order && !credit && (
            <View style={{ marginTop: 4 }}>
              <Text>{t("terms.noEarlyDiscount")}</Text>
              <Text>{t("terms.latePenalty")}</Text>
              <Text>{t("terms.recoveryFee")}</Text>
            </View>
          )}
        </View>

        {closing && <Text style={[styles.paragraph, { marginTop: 12 }]}>{pdfText(closing)}</Text>}

        {bank && !credit && (
          <View
            wrap={false}
            style={{
              marginTop: 16,
              backgroundColor: PDF_COLORS.mist,
              padding: 12,
              gap: 3,
              fontSize: 8.5,
            }}
          >
            <Text style={[styles.strong, { fontSize: 10, marginBottom: 6 }]}>
              {t("bank.title")}
            </Text>
            <BankRow label={t("bank.beneficiary")}>{value(bank.beneficiary)}</BankRow>
            <BankRow label={t("bank.bic")}>{value(bank.bic)}</BankRow>
            <BankRow label={t("bank.iban")}>{value(bank.iban)}</BankRow>
            {bank.intermediaryBic && (
              <BankRow label={t("bank.intermediaryBic")}>{value(bank.intermediaryBic)}</BankRow>
            )}
            {bank.reference && (
              <BankRow label={t("bank.reference")}>{value(bank.reference)}</BankRow>
            )}
          </View>
        )}
      </PdfPage>
    </Document>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", fontSize: 8.5, marginBottom: 3 }}>
      <Text style={[styles.strong, { width: 110 }]}>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}

function BankRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row" }}>
      <Text style={[styles.strong, { width: 150 }]}>{label}</Text>
      {children}
    </View>
  );
}

function Cell({ index, bold, children }: { index: number; bold?: boolean; children: ReactNode }) {
  return (
    <Text
      style={{
        width: COLUMNS[index],
        paddingRight: index === COLUMNS.length - 1 ? 0 : 4,
        textAlign: index === 0 ? "left" : "right",
        fontSize: 8.5,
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
        {
          flexDirection: "row",
          justifyContent: "space-between",
          paddingVertical: 5,
          paddingHorizontal: 8,
          fontSize: 8.5,
          fontWeight: 600,
        },
        strong ? { backgroundColor: PDF_COLORS.mist, fontWeight: 700 } : {},
      ]}
    >
      <Text>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}
