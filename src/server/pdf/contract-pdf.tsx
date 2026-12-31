import "server-only";
import { Document, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import { hasRealEmail } from "@/lib/client-email";
import type { ContractContent } from "@/lib/contract";
import type { AmendmentContent, ContractDriver } from "@/lib/contract-amendment";
import { PDF_ACCENTS, type DocumentTemplateContent } from "@/lib/document-template";
import { maskContractForEmail } from "@/lib/pdf-mask";
import { PdfPage, Rows, SectionTitle, Signature } from "./layout";
import { styles } from "./styles";
import { pdfFormatter, pdfText, pdfTranslator } from "./text";

/**
 * What the contract PDF needs: the frozen contract, its amendments and the signatures of the
 * current version (ContractFile from getContract, or a sample).
 */
export type ContractPdfData = {
  reference: string;
  /** Courtesy car: its customer never sees a price (D76, D82), only that the partner pays. */
  billedToPartner: boolean;
  contract: {
    number: string;
    createdAt: Date;
    content: ContractContent;
    amendments: {
      number: number;
      createdAt: Date;
      createdByName: string;
      content: AmendmentContent | null;
    }[];
  };
  discountRequests: {
    percent: number;
    totalCents: number;
    previousTotalCents: number;
    decidedAt: Date | null;
  }[];
  extensions: { newEndAt: Date; extraCents: number; totalCents: number; decidedAt: Date | null }[];
  signatures: {
    customer: {
      signerName: string;
      signedAt: Date;
      drawing: string | null;
      witnessName: string | null;
    } | null;
    agency: {
      signerName: string;
      signedAt: Date;
      drawing: string | null;
      witnessName: string | null;
    } | null;
  };
};

/**
 * The rental contract as a PDF, in the order of the web page (contract-document.tsx): every
 * value from the frozen content, labels from the translations. `variant: "email"` leaves out the
 * licence and identity numbers and the birth date (D61, docs/legal.md).
 */
export function ContractPdf({
  data,
  template,
  locale,
  variant,
  sample = false,
}: {
  data: ContractPdfData;
  template: DocumentTemplateContent;
  locale: Locale;
  variant: "full" | "email";
  sample?: boolean;
}) {
  const t = pdfTranslator(locale, "Contract");
  const partnerPaid = data.billedToPartner;
  const tc = pdfTranslator(locale, "Cars");
  const tp = pdfTranslator(locale, "Pdf");
  const f = pdfFormatter(locale);
  const accent = PDF_ACCENTS[template.accent];
  const withheld = tp("withheld");
  const { content: c, amendments } =
    variant === "email"
      ? maskContractForEmail(data.contract.content, data.contract.amendments, withheld)
      : { content: data.contract.content, amendments: data.contract.amendments };
  const instant = (iso: string) => f.dateTime(new Date(iso));
  const text = (value: string) => pdfText(value);
  const orMissing = (value: string | null, missing = t("notProvided")): ReactNode =>
    value === null ? <Text style={styles.danger}>{missing}</Text> : text(value);
  const toComplete = (value: string | null) => orMissing(value, t("toComplete"));
  // A masked birth date is the "withheld" text, not a day.
  const birthDate = (value: string | null) =>
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? f.day(value) : value;
  const termsVersion = t("termsVersion", {
    version: c.terms.version,
    date: f.dateLong(new Date(c.terms.date)),
  });
  const withNote = (main: string, ...notes: (string | false | undefined)[]) => (
    <View>
      <Text>{main}</Text>
      {notes.filter(Boolean).map((n, i) => (
        <Text key={i} style={[styles.muted, styles.small]}>
          {n}
        </Text>
      ))}
    </View>
  );

  return (
    <Document title={`${t("title")} ${data.contract.number}`} language={locale}>
      <PdfPage template={template} locale={locale} number={data.contract.number} sample={sample}>
        <Text style={[styles.mono, styles.muted]}>{data.reference}</Text>
        <Text style={[styles.title, { color: accent.text }]}>{t("title")}</Text>
        <Text style={{ marginBottom: 10 }}>{t("number", { number: data.contract.number })}</Text>

        {/* Amendments first, as on the web page: the reader sees what changed. */}
        {data.discountRequests.map((a, i) => (
          <Text key={`d${i}`} style={[styles.note, { borderLeftColor: accent.rule }]}>
            {t("amendment", {
              date: a.decidedAt ? f.dateTime(a.decidedAt) : "",
              percent: a.percent,
              total: f.money(a.totalCents),
              previous: f.money(a.previousTotalCents),
            })}
          </Text>
        ))}
        {data.extensions.map((e, i) => (
          <Text key={`e${i}`} style={[styles.note, { borderLeftColor: accent.rule }]}>
            {partnerPaid
              ? t("extensionAmendmentPartner", {
                  date: e.decidedAt ? f.dateTime(e.decidedAt) : "",
                  end: f.dateTime(e.newEndAt),
                })
              : t("extensionAmendment", {
                  date: e.decidedAt ? f.dateTime(e.decidedAt) : "",
                  end: f.dateTime(e.newEndAt),
                  extra: f.money(e.extraCents),
                  total: f.money(e.totalCents),
                })}
          </Text>
        ))}
        {amendments.map((a) => (
          // Breakable: an amendment taller than the space left on the page must not lose its end
          // (the signature covers all of it). The heading keeps a few lines below it.
          <View key={`a${a.number}`} style={[styles.note, { borderLeftColor: accent.rule }]}>
            <Text style={styles.strong} minPresenceAhead={40}>
              {t("change.heading", {
                number: a.number,
                date: f.dateTime(a.createdAt),
                name: text(a.createdByName),
              })}
            </Text>
            {a.content ? (
              <Rows rows={amendmentRows(a.content, t, f, partnerPaid)} breakable />
            ) : (
              <Text style={styles.danger}>{t("change.unreadable")}</Text>
            )}
          </View>
        ))}

        <Text style={[styles.small, { marginTop: 6 }]}>
          {t("issuedOn", { date: f.dateTime(data.contract.createdAt) })}
        </Text>
        <Text style={[styles.muted, styles.small, styles.paragraph]}>{t("intro")}</Text>
        {c.custom?.intro && <Text style={styles.paragraph}>{text(c.custom.intro)}</Text>}

        <SectionTitle accent={accent.text}>{t("parties")}</SectionTitle>
        <View style={styles.columns}>
          <View style={styles.column}>
            <Text style={styles.subTitle}>{t("seller.title")}</Text>
            <Rows
              rows={[
                [t("seller.companyName"), toComplete(c.seller.companyName)],
                [t("seller.legalForm"), toComplete(c.seller.legalForm)],
                [t("seller.address"), toComplete(c.seller.address)],
                [t("seller.registration"), toComplete(c.seller.registration)],
                [t("seller.vatNumber"), toComplete(c.seller.vatNumber)],
                [t("seller.email"), toComplete(c.seller.email)],
                [t("seller.phone"), toComplete(c.seller.phone)],
                [
                  t("seller.mediator"),
                  c.seller.mediatorName
                    ? withNote(text(c.seller.mediatorName), c.seller.mediatorWebsite ?? undefined)
                    : toComplete(null),
                ],
              ]}
            />
          </View>
          <View style={styles.column}>
            <Text style={styles.subTitle}>{t("customer.title")}</Text>
            <Rows
              rows={[
                [t("customer.name"), text(c.customer.name)],
                [
                  t("customer.email"),
                  hasRealEmail(c.customer.email) ? c.customer.email : t("customer.noEmail"),
                ],
                ...(c.customer.phone !== undefined
                  ? ([[t("customer.phone"), orMissing(c.customer.phone)]] as [string, ReactNode][])
                  : []),
              ]}
            />
            <Text style={[styles.subTitle, { marginTop: 10 }]}>{t("driver.title")}</Text>
            <Rows
              rows={[
                [t("driver.name"), orMissing(c.driver.name)],
                [t("driver.birthDate"), orMissing(birthDate(c.driver.birthDate))],
                [t("driver.address"), orMissing(c.driver.address)],
                [t("driver.licenseNumber"), orMissing(c.driver.licenseNumber)],
                ...(c.driver.idNumber !== undefined
                  ? ([[t("driver.idNumber"), orMissing(c.driver.idNumber)]] as [
                      string,
                      ReactNode,
                    ][])
                  : []),
              ]}
            />
          </View>
        </View>

        <SectionTitle accent={accent.text}>{t("vehicle.title")}</SectionTitle>
        <Rows
          rows={[
            [t("vehicle.vehicle"), text(`${c.vehicle.brand} ${c.vehicle.model}`)],
            [t("vehicle.year"), String(c.vehicle.year)],
            [
              t("vehicle.plate"),
              <Text key="plate" style={styles.mono}>
                {c.vehicle.plate}
              </Text>,
            ],
            [t("vehicle.category"), tc(`category.${c.vehicle.category}`)],
            [t("vehicle.fuel"), tc(`fuel.${c.vehicle.fuel}`)],
            [t("vehicle.transmission"), tc(`transmission.${c.vehicle.transmission}`)],
            [t("vehicle.seats"), String(c.vehicle.seats)],
          ]}
        />

        {c.insurance === null && (
          <>
            <SectionTitle accent={accent.text}>{t("insurance.title")}</SectionTitle>
            <Rows rows={[[t("insurance.policyNumber"), orMissing(null)]]} />
          </>
        )}
        {c.insurance && (
          <>
            <SectionTitle accent={accent.text}>{t("insurance.title")}</SectionTitle>
            <Rows
              rows={[
                [t("insurance.insurer"), orMissing(c.insurance.insurerName)],
                [t("insurance.policyNumber"), text(c.insurance.policyNumber)],
                [
                  t("insurance.excess"),
                  withNote(
                    c.insurance.excessCents === null
                      ? t("notProvided")
                      : f.money(c.insurance.excessCents),
                    t("insurance.excessNote"),
                  ),
                ],
              ]}
            />
          </>
        )}

        <SectionTitle accent={accent.text}>{t("period.title")}</SectionTitle>
        <Rows
          rows={[
            [t("period.start"), instant(c.period.startAt)],
            [
              t("period.end"),
              withNote(
                c.period.endAt ? instant(c.period.endAt) : t("period.openEnd"),
                t("period.timeZone"),
              ),
            ],
            ...(partnerPaid
              ? []
              : ([
                  [
                    t("period.daysBilled"),
                    c.period.daysBilled === null
                      ? t("period.atReturn")
                      : t("period.days", { days: c.period.daysBilled }),
                  ],
                ] as [string, ReactNode][])),
            ...(c.places
              ? ([
                  [t("period.pickupPlace"), toComplete(c.places.pickup)],
                  [t("period.returnPlace"), toComplete(c.places.return)],
                  [t("period.delivery"), t("period.deliveryNone")],
                ] as [string, ReactNode][])
              : []),
          ]}
        />

        <SectionTitle accent={accent.text}>{t("price.title")}</SectionTitle>
        <Rows
          rows={
            partnerPaid
              ? [[t("price.payment"), t("price.partnerPaid")]]
              : [
                  [t("price.dailyRate"), f.money(c.price.dailyRateCents)],
                  ...(c.price.discount
                    ? ([
                        [
                          t("price.discount", { percent: c.price.discount.percent }),
                          f.money(-c.price.discount.amountCents),
                        ],
                      ] as [string, ReactNode][])
                    : []),
                  ...(c.price.delivery
                    ? ([
                        [
                          c.price.delivery.km === null
                            ? t("price.delivery")
                            : t("price.deliveryKm", { km: c.price.delivery.km }),
                          f.money(c.price.delivery.feeCents),
                        ],
                      ] as [string, ReactNode][])
                    : []),
                  ...(c.price.options ?? []).map((o): [string, ReactNode] => [
                    text(o.name),
                    withNote(
                      f.money(o.totalCents),
                      (o.unit === "RENTAL"
                        ? t("price.optionFlat")
                        : t("price.optionPerDay", {
                            days: c.period.daysBilled ?? 0,
                            amount: f.money(o.dailyRateCents),
                          })) + (o.description ? ` · ${text(o.description)}` : ""),
                    ),
                  ]),
                  [
                    t("price.total"),
                    withNote(
                      c.period.endAt === null
                        ? t("price.totalAtReturn")
                        : f.money(c.price.totalCents),
                      text(c.notes.totalNote),
                    ),
                  ],
                  [t("price.payment"), text(c.notes.paymentNote)],
                  [
                    t("price.deposit"),
                    withNote(
                      f.money(c.price.depositCents),
                      text(c.notes.depositNote),
                      c.price.youngDriverDeposit && t("price.youngDriver"),
                    ),
                  ],
                  [t("price.cancellation"), text(c.notes.cancellationNote)],
                ]
          }
        />
        <Text style={[styles.note, { borderLeftColor: accent.rule, marginTop: 6 }]}>
          {text(c.notes.noWithdrawal)}
        </Text>

        <SectionTitle accent={accent.text}>{t("acceptance.title")}</SectionTitle>
        <Text>
          {c.acceptance.termsVersion && c.acceptance.termsAcceptedAt
            ? t(
                c.acceptance.recordedByStaff
                  ? "acceptance.acceptedAtAgency"
                  : "acceptance.accepted",
                {
                  version: c.acceptance.termsVersion,
                  date: instant(c.acceptance.termsAcceptedAt),
                },
              )
            : t("acceptance.missing")}
        </Text>

        {c.custom && c.custom.clauses.length > 0 && (
          <>
            <SectionTitle accent={accent.text}>{t("clauses.title")}</SectionTitle>
            {c.custom.clauses.map((clause, i) => (
              <View key={i} style={styles.paragraph}>
                <Text style={styles.subTitle} minPresenceAhead={20}>
                  {text(clause.title)}
                </Text>
                <Text>{text(clause.text)}</Text>
              </View>
            ))}
          </>
        )}
        {c.custom?.closing && (
          <Text style={[styles.paragraph, { marginTop: 8 }]}>{text(c.custom.closing)}</Text>
        )}

        <View wrap={false}>
          <SectionTitle accent={accent.text}>{t("signature.title")}</SectionTitle>
          <View style={styles.columns}>
            {(
              [
                ["customer", data.signatures.customer],
                ["agency", data.signatures.agency],
              ] as const
            ).map(([side, s]) => (
              <View key={side} style={styles.column}>
                <Text style={styles.subTitle}>{t(`signature.${side}`)}</Text>
                {s ? (
                  <>
                    <Text>
                      {tp("signatureAt", {
                        name: text(s.signerName),
                        date: f.dateTime(s.signedAt),
                      })}
                    </Text>
                    {s.witnessName && (
                      <Text style={[styles.muted, styles.small]}>
                        {t("signature.signedOnSite", { witness: text(s.witnessName) })}
                      </Text>
                    )}
                    <Signature drawing={s.drawing} />
                  </>
                ) : (
                  <Text style={styles.danger}>{tp("noSignature")}</Text>
                )}
              </View>
            ))}
          </View>
          <Text style={[styles.muted, styles.small, { marginTop: 6 }]}>{t("signature.note")}</Text>
        </View>

        {/* The terms exactly as frozen, on their own pages. */}
        <View break>
          <Text style={[styles.title, { color: accent.text, fontSize: 16 }]}>
            {text(c.terms.title)}
          </Text>
          <Text style={[styles.muted, styles.small, styles.paragraph]}>{termsVersion}</Text>
          <TermsSections sections={c.terms.sections} accent={accent.text} />
        </View>
      </PdfPage>
    </Document>
  );
}

/** Articles of the terms: title then paragraphs, plain text. */
export function TermsSections({
  sections,
  accent,
}: {
  sections: { key: string; title: string; paragraphs: string[] }[];
  accent: string;
}) {
  return (
    <>
      {sections.map((s) => (
        <View key={s.key} style={{ marginBottom: 6 }}>
          <Text style={[styles.subTitle, { color: accent }]} minPresenceAhead={30}>
            {pdfText(s.title)}
          </Text>
          {s.paragraphs.map((p, i) => (
            <Text key={i} style={[styles.paragraph, styles.small]}>
              {pdfText(p)}
            </Text>
          ))}
        </View>
      ))}
    </>
  );
}

function amendmentRows(
  a: AmendmentContent,
  t: ReturnType<typeof pdfTranslator<"Contract">>,
  f: ReturnType<typeof pdfFormatter>,
  partnerPaid: boolean,
): [string, ReactNode][] {
  const rows: [string, ReactNode][] = [];
  if (a.additionalDriver) {
    rows.push([
      t("change.additionalDriver"),
      t("change.driverLine", {
        name: pdfText(a.additionalDriver.name),
        license: a.additionalDriver.licenseNumber,
        id: a.additionalDriver.idNumber,
      }),
    ]);
  }
  if (a.driver) {
    const line = (d: ContractDriver) =>
      t("change.correctedDriverLine", {
        name: pdfText(d.name),
        // A date, or the text shown in its place in the emailed copy (maskContractForEmail).
        birth: d.birthDate
          ? /^\d{4}-\d{2}-\d{2}$/.test(d.birthDate)
            ? f.day(d.birthDate)
            : d.birthDate
          : t("notProvided"),
        license: d.licenseNumber ?? t("notProvided"),
        id: d.idNumber ?? t("notProvided"),
        address: d.address ? pdfText(d.address) : t("notProvided"),
      });
    rows.push([t("change.driver"), line(a.driver)]);
    rows.push([t("change.previousDriver"), line(a.driver.previous)]);
    if (a.driver.depositCents > 0) {
      rows.push([t("change.deposit"), f.money(a.driver.depositCents)]);
    }
  }
  if (a.pickupPlace) rows.push([t("change.pickupPlace"), pdfText(a.pickupPlace)]);
  if (a.returnPlace) rows.push([t("change.returnPlace"), pdfText(a.returnPlace)]);
  if (a.schedule) {
    rows.push([
      t("change.schedule"),
      a.schedule.endAt === null
        ? t("change.scheduleOpenLine", { start: f.dateTime(new Date(a.schedule.startAt)) })
        : t("change.scheduleLine", {
            start: f.dateTime(new Date(a.schedule.startAt)),
            end: f.dateTime(new Date(a.schedule.endAt)),
            days: a.schedule.days,
          }),
    ]);
    if (!partnerPaid)
      rows.push([
        t("change.scheduleTotal"),
        a.schedule.endAt === null
          ? t("price.totalAtReturn")
          : t("change.scheduleTotalLine", {
              total: f.money(a.schedule.totalCents),
              previous: f.money(a.schedule.previousTotalCents),
            }),
      ]);
    if (!partnerPaid && a.schedule.dailyRateCents !== undefined) {
      rows.push([
        t("change.scheduleRate"),
        t("change.scheduleTotalLine", {
          total: f.money(a.schedule.dailyRateCents),
          previous: f.money(a.schedule.previousDailyRateCents ?? a.schedule.dailyRateCents),
        }),
      ]);
    }
  }
  if (a.vehicle) {
    rows.push([
      t("change.vehicle"),
      t("change.vehicleLine", {
        name: pdfText(a.vehicle.name),
        plate: a.vehicle.plate,
        previousName: pdfText(a.vehicle.previousName),
        previousPlate: a.vehicle.previousPlate,
      }),
    ]);
    if (!partnerPaid)
      rows.push([
        t("change.vehiclePrice"),
        t("change.vehiclePriceLine", {
          total: f.money(a.vehicle.totalCents),
          previous: f.money(a.vehicle.previousTotalCents),
          rate: f.money(a.vehicle.dailyRateCents),
          deposit: f.money(a.vehicle.depositCents),
        }),
      ]);
  }
  if (a.clause) rows.push([t("change.clause"), pdfText(a.clause)]);
  return rows;
}
