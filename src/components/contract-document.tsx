import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { DraftNotice, LegalSection } from "@/components/legal-page";
import { PrintButton } from "@/components/print-button";
import { ACTION_LINK, LABEL, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import type { ContractContent } from "@/lib/contract";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import type { ContractFile } from "@/server/contracts";

/**
 * Printable rental contract (customer and staff pages). Every value comes from the frozen
 * RentalContract.content, the terms text included; only labels come from the translations.
 * Callers have checked access (requireUser + own booking, or requireAdmin).
 */
export async function ContractDocument({
  file,
  backHref,
  signing,
}: {
  file: ContractFile;
  backHref: string;
  /** The signature form or button of this side, when there is something left to sign. */
  signing?: ReactNode;
}) {
  const [t, format] = await Promise.all([getTranslations("Contract"), getFormatter()]);
  const { contract } = file;

  return (
    <article className="max-w-3xl space-y-10">
      <header className="space-y-3">
        <Link href={backHref} className={`${ACTION_LINK} print:hidden`}>
          <span aria-hidden="true">←</span>
          {t("back")}
        </Link>
        <p className={`${LABEL} text-muted font-mono`}>{file.reference}</p>
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
      </header>
      {file.discountRequests.map((a, i) => (
        <p key={`discount-${i}`} role="note" className="border-accent border-l-4 py-2 pl-4">
          {t("amendment", {
            date: a.decidedAt ? format.dateTime(a.decidedAt, DATE_TIME_FORMAT) : "",
            percent: a.percent,
            total: formatCents(format, a.totalCents),
            previous: formatCents(format, a.previousTotalCents),
          })}
        </p>
      ))}
      {file.extensions.map((e, i) => (
        <p key={`extension-${i}`} role="note" className="border-accent border-l-4 py-2 pl-4">
          {t("extensionAmendment", {
            date: e.decidedAt ? format.dateTime(e.decidedAt, DATE_TIME_FORMAT) : "",
            end: format.dateTime(e.newEndAt, DATE_TIME_FORMAT),
            extra: formatCents(format, e.extraCents),
            total: formatCents(format, e.totalCents),
          })}
        </p>
      ))}
      {contract?.content && (
        <section className="break-inside-avoid space-y-4">
          <h2 className={`${LABEL} text-muted`}>{t("signature.title")}</h2>
          <dl className="border-t">
            {(
              [
                ["customer", file.signatures.customer],
                ["agency", file.signatures.agency],
              ] as const
            ).map(([side, signature]) => (
              <div key={side} className="flex flex-wrap justify-between gap-x-5 border-b py-2">
                <dt className="text-muted text-sm">{t(`signature.${side}`)}</dt>
                <dd className="text-right text-sm">
                  {signature ? (
                    t("signature.signed", {
                      name: signature.signerName,
                      date: format.dateTime(signature.signedAt, DATE_TIME_FORMAT),
                    })
                  ) : (
                    <span className="text-danger">{t("signature.missing")}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-muted text-xs">{t("signature.note")}</p>
          {signing && (
            <p className="print:hidden">
              <a href="#sign" className={ACTION_LINK}>
                {t("signature.readThenSign")}
                <span aria-hidden="true">↓</span>
              </a>
            </p>
          )}
        </section>
      )}
      {contract?.content ? (
        <ContractBody
          content={contract.content}
          locale={contract.locale}
          issuedAt={contract.createdAt}
        />
      ) : (
        <p role="note" className="border-accent border-l-4 py-2 pl-4">
          {t("none")}
        </p>
      )}
      {/* After the contract and the terms: the box says they have been read. */}
      {contract?.content && signing && (
        <section id="sign" className="space-y-4 border-t pt-8 print:hidden">
          <h2 className="text-xl font-semibold">{t("signature.signTitle")}</h2>
          {signing}
        </section>
      )}
    </article>
  );
}

async function ContractBody({
  content: c,
  locale,
  issuedAt,
}: {
  content: ContractContent;
  locale: string;
  issuedAt: Date;
}) {
  const [t, tc, format] = await Promise.all([
    getTranslations("Contract"),
    getTranslations("Cars"),
    getFormatter(),
  ]);
  const instant = (iso: string) => format.dateTime(new Date(iso), DATE_TIME_FORMAT);
  const orMissing = (value: string | null, missing = t("notProvided")): ReactNode =>
    value ?? <span className="text-danger">{missing}</span>;
  const toComplete = (value: string | null) => orMissing(value, t("toComplete"));

  return (
    <>
      <div className="space-y-4">
        <p className="text-sm">
          {t("issuedOn", { date: format.dateTime(issuedAt, DATE_TIME_FORMAT) })}
        </p>
        <p className="text-muted max-w-prose text-sm">{t("intro")}</p>
        <PrintButton label={t("print")} />
      </div>

      <Block title={t("parties")}>
        <div className="grid gap-8 md:grid-cols-2 print:grid-cols-2">
          <Fields
            title={t("seller.title")}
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
                c.seller.mediatorName ? (
                  <>
                    {c.seller.mediatorName}
                    {c.seller.mediatorWebsite && (
                      <span className="block">{c.seller.mediatorWebsite}</span>
                    )}
                  </>
                ) : (
                  toComplete(null)
                ),
              ],
            ]}
          />
          <div className="space-y-8">
            <Fields
              title={t("customer.title")}
              rows={[
                [t("customer.name"), c.customer.name],
                [t("customer.email"), c.customer.email],
              ]}
            />
            <Fields
              title={t("driver.title")}
              rows={[
                [t("driver.name"), orMissing(c.driver.name)],
                [
                  t("driver.birthDate"),
                  orMissing(
                    c.driver.birthDate &&
                      // A calendar day, not an instant: read and shown in UTC.
                      format.dateTime(new Date(c.driver.birthDate), {
                        dateStyle: "long",
                        timeZone: "UTC",
                      }),
                  ),
                ],
                [t("driver.address"), orMissing(c.driver.address)],
                [t("driver.licenseNumber"), orMissing(c.driver.licenseNumber)],
              ]}
            />
          </div>
        </div>
      </Block>

      <Block title={t("vehicle.title")}>
        <Fields
          rows={[
            [t("vehicle.vehicle"), `${c.vehicle.brand} ${c.vehicle.model}`],
            [t("vehicle.year"), String(c.vehicle.year)],
            [
              t("vehicle.plate"),
              <span key="plate" className="font-mono">
                {c.vehicle.plate}
              </span>,
            ],
            [t("vehicle.category"), tc(`category.${c.vehicle.category}`)],
            [t("vehicle.fuel"), tc(`fuel.${c.vehicle.fuel}`)],
            [t("vehicle.transmission"), tc(`transmission.${c.vehicle.transmission}`)],
            [t("vehicle.seats"), String(c.vehicle.seats)],
          ]}
        />
      </Block>

      {/* Absent before schema 5 (hidden); null when the vehicle had no policy filled in: said
          plainly, the guarantees being part of what the customer must be told. */}
      {c.insurance === null && (
        <Block title={t("insurance.title")}>
          <Fields rows={[[t("insurance.policyNumber"), orMissing(null)]]} />
        </Block>
      )}
      {c.insurance && (
        <Block title={t("insurance.title")}>
          <Fields
            rows={[
              [t("insurance.insurer"), orMissing(c.insurance.insurerName)],
              [t("insurance.policyNumber"), c.insurance.policyNumber],
              [
                t("insurance.excess"),
                <>
                  {orMissing(
                    c.insurance.excessCents === null
                      ? null
                      : formatCents(format, c.insurance.excessCents),
                  )}
                  <span className="text-muted block text-xs">{t("insurance.excessNote")}</span>
                </>,
              ],
            ]}
          />
        </Block>
      )}

      <Block title={t("period.title")}>
        <Fields
          rows={[
            [t("period.start"), instant(c.period.startAt)],
            [
              t("period.end"),
              <>
                {instant(c.period.endAt)}
                <span className="text-muted block text-xs">{t("period.timeZone")}</span>
              </>,
            ],
            [t("period.daysBilled"), t("period.days", { days: c.period.daysBilled })],
          ]}
        />
      </Block>

      <Block title={t("price.title")}>
        <Fields
          rows={[
            [t("price.dailyRate"), formatCents(format, c.price.dailyRateCents)],
            ...(c.price.discount
              ? ([
                  [
                    t("price.discount", { percent: c.price.discount.percent }),
                    formatCents(format, -c.price.discount.amountCents),
                  ],
                ] as [string, ReactNode][])
              : []),
            [
              t("price.total"),
              <>
                <span className="font-semibold">{formatCents(format, c.price.totalCents)}</span>
                <span className="text-muted block text-xs">{c.notes.totalNote}</span>
              </>,
            ],
            [t("price.payment"), c.notes.paymentNote],
            [
              t("price.deposit"),
              <>
                {formatCents(format, c.price.depositCents)}
                <span className="text-muted block text-xs">{c.notes.depositNote}</span>
                {c.price.youngDriverDeposit && (
                  <span className="text-muted block text-xs">{t("price.youngDriver")}</span>
                )}
              </>,
            ],
            [t("price.cancellation"), c.notes.cancellationNote],
          ]}
        />
        <p className="border-accent border-l-4 pl-4 text-sm">{c.notes.noWithdrawal}</p>
      </Block>

      <Block title={t("acceptance.title")}>
        <p className="text-sm">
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
        </p>
      </Block>

      {/* The terms exactly as frozen, in the language the customer read them in. */}
      <section lang={locale} className="space-y-8 border-t pt-8 print:break-before-page">
        <header className="space-y-2">
          <h2 className="text-2xl font-semibold">{c.terms.title}</h2>
          <p className="text-muted text-sm">
            {t("termsVersion", {
              version: c.terms.version,
              date: format.dateTime(new Date(c.terms.date), { dateStyle: "long" }),
            })}
          </p>
        </header>
        {c.terms.draftNotice && <DraftNotice>{c.terms.draftNotice}</DraftNotice>}
        {c.terms.sections.map((s) => (
          <LegalSection key={s.key} title={s.title} level={3}>
            {s.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </LegalSection>
        ))}
      </section>
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid space-y-4">
      <h2 className={`${LABEL} text-muted`}>{title}</h2>
      {children}
    </section>
  );
}

function Fields({ title, rows }: { title?: string; rows: [string, ReactNode][] }) {
  return (
    <div className="space-y-2">
      {title && <h3 className="font-semibold">{title}</h3>}
      <dl className="border-t">
        {rows.map(([term, value]) => (
          // Label column + value column, both left-aligned: values can be legal notes.
          <div
            key={term}
            className="grid gap-x-5 gap-y-0.5 border-b py-2 sm:grid-cols-[minmax(7rem,40%)_1fr]"
          >
            <dt className="text-muted text-sm">{term}</dt>
            <dd className="min-w-0 text-sm">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Link from a booking page to its contract page. */
export async function ContractLink({ href }: { href: string }) {
  const t = await getTranslations("Contract");
  return (
    <p>
      <Link href={href} className={ACTION_LINK}>
        {t("link")}
        <span aria-hidden="true">→</span>
      </Link>
    </p>
  );
}
