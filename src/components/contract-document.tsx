import { getFormatter, getTranslations } from "next-intl/server";
import { TermsDialog } from "./terms-dialog";
import type { ReactNode } from "react";
import { LineIcon } from "@/components/line-icon";
import { LegalSection } from "@/components/legal-page";
import { PrintButton } from "@/components/print-button";
import { SignatureImage } from "@/components/signature-image";
import {
  ACTION_LINK,
  BUTTON_PRIMARY,
  BUTTON_SECONDARY,
  INFO_TERM,
  INFO_VALUE,
  LABEL,
  PAGE_TITLE,
  PHONE_ACTION,
  SECTION_TITLE,
  SUBSECTION_TITLE,
} from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { hasRealEmail } from "@/lib/client-email";
import type { ContractContent } from "@/lib/contract";
import { formatDateTime } from "@/lib/date-format";
import type { ContractDriver } from "@/lib/contract-amendment";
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
  signingFirst = false,
  amending,
  signedNotice,
}: {
  file: ContractFile;
  /** Said at the top right after this side signed (the form is gone, the page back on top). */
  signedNotice?: string;
  /** Where "back" goes; none on a page opened from an email link (no account). */
  backHref?: string;
  /**
   * The signing block at the top, under the signature status, instead of after the contract:
   * the agency knows its contract, and a customer coming from the email link came to sign.
   */
  signingFirst?: boolean;
  /** Staff only: the form adding an amendment, while the booking is open. */
  amending?: ReactNode;
  /** The signature form or button of this side, when there is something left to sign. */
  signing?: ReactNode;
}) {
  const [t, format] = await Promise.all([getTranslations("Contract"), getFormatter()]);
  const driverLine = (d: ContractDriver) =>
    t("change.correctedDriverLine", {
      name: d.name,
      // A calendar day, not an instant: read and shown in UTC.
      birth: d.birthDate
        ? format.dateTime(new Date(d.birthDate), { dateStyle: "long", timeZone: "UTC" })
        : t("notProvided"),
      license: d.licenseNumber ?? t("notProvided"),
      id: d.idNumber ?? t("notProvided"),
      address: d.address ?? t("notProvided"),
    });
  const { contract } = file;

  return (
    // Wide screens (owner request): the contract on the left, its signatures and the signing form
    // on the right, kept in view while reading. Phones and print: one column, signing after.
    <article className="grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start print:block">
      <header className="space-y-3 lg:col-span-2">
        {backHref && (
          <Link href={backHref} className={`${ACTION_LINK} print:hidden`}>
            <span aria-hidden="true">←</span>
            {t("back")}
          </Link>
        )}
        <p className={`${LABEL} text-muted font-mono`}>{file.reference}</p>
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        {signedNotice && (
          <p
            role="status"
            className="border-accent bg-surface rounded-control border-l-4 px-4 py-3 font-medium print:hidden"
          >
            {signedNotice}
          </p>
        )}
        {contract && <p className="font-mono">{t("number", { number: contract.number })}</p>}
      </header>
      <div className={`min-w-0 space-y-10 ${signingFirst ? "max-lg:order-2" : ""}`}>
        {file.discountRequests.map((a, i) => (
          <p key={`discount-${i}`} role="note" className="border-accent border-l-4 py-2 pl-4">
            {t("amendment", {
              date: a.decidedAt ? formatDateTime(format, a.decidedAt) : "",
              percent: a.percent,
              total: formatCents(format, a.totalCents),
              previous: formatCents(format, a.previousTotalCents),
            })}
          </p>
        ))}
        {file.extensions.map((e, i) => (
          <p key={`extension-${i}`} role="note" className="border-accent border-l-4 py-2 pl-4">
            {file.billedToPartner
              ? t("extensionAmendmentPartner", {
                  date: e.decidedAt ? formatDateTime(format, e.decidedAt) : "",
                  end: formatDateTime(format, e.newEndAt),
                })
              : t("extensionAmendment", {
                  date: e.decidedAt ? formatDateTime(format, e.decidedAt) : "",
                  end: formatDateTime(format, e.newEndAt),
                  extra: formatCents(format, e.extraCents),
                  total: formatCents(format, e.totalCents),
                })}
          </p>
        ))}
        {contract?.amendments.map((a) => (
          <section
            key={`change-${a.number}`}
            aria-label={t("change.title", { number: a.number })}
            className="border-accent break-inside-avoid space-y-2 border-l-4 py-2 pl-4"
          >
            <p className="font-medium">
              {t("change.heading", {
                number: a.number,
                date: formatDateTime(format, a.createdAt),
                name: a.createdByName,
              })}
            </p>
            {a.content ? (
              <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                {a.content.additionalDriver && (
                  <div className="contents">
                    <dt className={INFO_TERM}>{t("change.additionalDriver")}</dt>
                    <dd className={INFO_VALUE}>
                      {t("change.driverLine", {
                        name: a.content.additionalDriver.name,
                        license: a.content.additionalDriver.licenseNumber,
                        id: a.content.additionalDriver.idNumber,
                      })}
                    </dd>
                  </div>
                )}
                {a.content.driver && (
                  <>
                    <div className="contents">
                      <dt className={INFO_TERM}>{t("change.driver")}</dt>
                      <dd className={INFO_VALUE}>{driverLine(a.content.driver)}</dd>
                    </div>
                    <div className="contents">
                      <dt className={INFO_TERM}>{t("change.previousDriver")}</dt>
                      <dd className={INFO_VALUE}>{driverLine(a.content.driver.previous)}</dd>
                    </div>
                    {a.content.driver.depositCents > 0 && (
                      <div className="contents">
                        <dt className={INFO_TERM}>{t("change.deposit")}</dt>
                        <dd className={`${INFO_VALUE} tabular-nums`}>
                          {formatCents(format, a.content.driver.depositCents)}
                        </dd>
                      </div>
                    )}
                  </>
                )}
                {a.content.pickupPlace && (
                  <div className="contents">
                    <dt className={INFO_TERM}>{t("change.pickupPlace")}</dt>
                    <dd className={INFO_VALUE}>{a.content.pickupPlace}</dd>
                  </div>
                )}
                {a.content.returnPlace && (
                  <div className="contents">
                    <dt className={INFO_TERM}>{t("change.returnPlace")}</dt>
                    <dd className={INFO_VALUE}>{a.content.returnPlace}</dd>
                  </div>
                )}
                {a.content.schedule && (
                  <>
                    <div className="contents">
                      <dt className={INFO_TERM}>{t("change.schedule")}</dt>
                      <dd className={`${INFO_VALUE} tabular-nums`}>
                        {a.content.schedule.endAt === null
                          ? t("change.scheduleOpenLine", {
                              start: formatDateTime(format, new Date(a.content.schedule.startAt)),
                            })
                          : t("change.scheduleLine", {
                              start: formatDateTime(format, new Date(a.content.schedule.startAt)),
                              end: formatDateTime(format, new Date(a.content.schedule.endAt)),
                              days: a.content.schedule.days,
                            })}
                      </dd>
                    </div>
                    {!file.billedToPartner && (
                      <div className="contents">
                        <dt className={INFO_TERM}>{t("change.scheduleTotal")}</dt>
                        <dd className={`${INFO_VALUE} tabular-nums`}>
                          {a.content.schedule.endAt === null
                            ? t("price.totalAtReturn")
                            : t("change.scheduleTotalLine", {
                                total: formatCents(format, a.content.schedule.totalCents),
                                previous: formatCents(
                                  format,
                                  a.content.schedule.previousTotalCents,
                                ),
                              })}
                        </dd>
                      </div>
                    )}
                    {!file.billedToPartner && a.content.schedule.dailyRateCents !== undefined && (
                      <div className="contents">
                        <dt className={INFO_TERM}>{t("change.scheduleRate")}</dt>
                        <dd className={`${INFO_VALUE} tabular-nums`}>
                          {t("change.scheduleTotalLine", {
                            total: formatCents(format, a.content.schedule.dailyRateCents),
                            previous: formatCents(
                              format,
                              a.content.schedule.previousDailyRateCents ??
                                a.content.schedule.dailyRateCents,
                            ),
                          })}
                        </dd>
                      </div>
                    )}
                  </>
                )}
                {a.content.vehicle && (
                  <>
                    <div className="contents">
                      <dt className={INFO_TERM}>{t("change.vehicle")}</dt>
                      <dd className={INFO_VALUE}>
                        {t("change.vehicleLine", {
                          name: a.content.vehicle.name,
                          plate: a.content.vehicle.plate,
                          previousName: a.content.vehicle.previousName,
                          previousPlate: a.content.vehicle.previousPlate,
                        })}
                      </dd>
                    </div>
                    {!file.billedToPartner && (
                      <div className="contents">
                        <dt className={INFO_TERM}>{t("change.vehiclePrice")}</dt>
                        <dd className={`${INFO_VALUE} tabular-nums`}>
                          {t("change.vehiclePriceLine", {
                            total: formatCents(format, a.content.vehicle.totalCents),
                            previous: formatCents(format, a.content.vehicle.previousTotalCents),
                            rate: formatCents(format, a.content.vehicle.dailyRateCents),
                            deposit: formatCents(format, a.content.vehicle.depositCents),
                          })}
                        </dd>
                      </div>
                    )}
                  </>
                )}
                {a.content.clause && (
                  <div className="contents">
                    <dt className={INFO_TERM}>{t("change.clause")}</dt>
                    <dd className={`${INFO_VALUE} whitespace-pre-line`}>{a.content.clause}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-danger text-sm">{t("change.unreadable")}</p>
            )}
          </section>
        ))}
        {amending}
        {contract?.content ? (
          <ContractBody
            content={contract.content}
            locale={contract.locale}
            issuedAt={contract.createdAt}
            partnerPaid={file.billedToPartner}
          />
        ) : (
          <p role="note" className="border-accent border-l-4 py-2 pl-4">
            {t("none")}
          </p>
        )}
      </div>
      {contract?.content && (
        <aside
          className={`bg-surface rounded-card break-inside-avoid space-y-4 p-4 sm:p-5 lg:sticky lg:top-20 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto print:mt-10 print:bg-transparent print:p-0 ${signingFirst ? "max-lg:order-1" : ""}`}
        >
          <h2 className={SECTION_TITLE}>{t("signature.title")}</h2>
          <dl className="border-t">
            {(
              [
                ["customer", file.signatures.customer],
                ["agency", file.signatures.agency],
              ] as const
            ).map(([side, signature]) => (
              <div key={side} className="flex flex-wrap justify-between gap-x-5 border-b py-2">
                <dt className={INFO_TERM}>{t(`signature.${side}`)}</dt>
                <dd className={`${INFO_VALUE} text-right`}>
                  {signature ? (
                    <>
                      {t("signature.signed", {
                        name: signature.signerName,
                        date: formatDateTime(format, signature.signedAt),
                      })}
                      {signature.witnessName && (
                        <span className="text-muted block text-sm font-normal">
                          {t("signature.signedOnSite", { witness: signature.witnessName })}
                        </span>
                      )}
                      <SignatureImage
                        drawing={signature.drawing}
                        label={t("signature.drawn", { name: signature.signerName })}
                      />
                    </>
                  ) : (
                    <span className="text-danger">{t("signature.missing")}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-muted text-sm">{t("signature.note")}</p>
          {/* The box says the contract and the terms have been read: beside them on wide
              screens, after them on phones (unless this side came to sign: signingFirst). */}
          {signing && (
            <div id="sign" className="scroll-mt-24 space-y-4 border-t pt-6 print:hidden">
              <h2 className={SECTION_TITLE}>{t("signature.signTitle")}</h2>
              {signing}
            </div>
          )}
        </aside>
      )}
    </article>
  );
}

async function ContractBody({
  content: c,
  locale,
  issuedAt,
  partnerPaid,
}: {
  content: ContractContent;
  locale: string;
  issuedAt: Date;
  /** Courtesy car: its customer never sees a price (D76, D82), only that the partner pays. */
  partnerPaid: boolean;
}) {
  const [t, tc, format] = await Promise.all([
    getTranslations("Contract"),
    getTranslations("Cars"),
    getFormatter(),
  ]);
  const instant = (iso: string) => formatDateTime(format, new Date(iso));
  const termsVersion = t("termsVersion", {
    version: c.terms.version,
    date: format.dateTime(new Date(c.terms.date), { dateStyle: "long" }),
  });
  /** The articles; in the dialog each one folds behind a "+", in print all open. */
  const termsBody = (printed: boolean) => (
    <>
      {printed && <p className="text-muted text-sm">{termsVersion}</p>}
      {c.terms.sections.map((s) => (
        <LegalSection key={s.key} title={s.title} level={3} foldable={!printed}>
          {s.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </LegalSection>
      ))}
    </>
  );
  const orMissing = (value: string | null, missing = t("notProvided")): ReactNode =>
    value ?? <span className="text-danger">{missing}</span>;
  const toComplete = (value: string | null) => orMissing(value, t("toComplete"));

  return (
    <>
      <div className="space-y-4">
        <p className="text-sm">{t("issuedOn", { date: formatDateTime(format, issuedAt) })}</p>
        <p className="text-muted max-w-prose text-sm">{t("intro")}</p>
        {/* Free text of the document template, frozen in the contract (schema 9, D61). */}
        {c.custom?.intro && (
          <p className="max-w-prose text-sm whitespace-pre-line">{c.custom.intro}</p>
        )}
        <PrintButton label={t("print")} />
      </div>

      <Block title={t("parties")}>
        {/* Two parties side by side only where the column is wide: from lg the contract shares the
            screen with the signatures (owner: the values broke letter by letter). */}
        <div className="grid gap-8 md:max-lg:grid-cols-2 2xl:grid-cols-2 print:grid-cols-2">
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
                // A customer without email (D28): never the placeholder address.
                [
                  t("customer.email"),
                  hasRealEmail(c.customer.email) ? c.customer.email : t("customer.noEmail"),
                ],
                // Schema 6 onwards (first page of the agency's CGL).
                ...(c.customer.phone !== undefined
                  ? ([[t("customer.phone"), orMissing(c.customer.phone)]] as [string, ReactNode][])
                  : []),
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
                ...(c.driver.idNumber !== undefined
                  ? ([[t("driver.idNumber"), orMissing(c.driver.idNumber)]] as [
                      string,
                      ReactNode,
                    ][])
                  : []),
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
                  <span className="text-muted block text-sm">{t("insurance.excessNote")}</span>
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
                {c.period.endAt ? instant(c.period.endAt) : t("period.openEnd")}
                <span className="text-muted block text-sm">{t("period.timeZone")}</span>
              </>,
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
      </Block>

      <Block title={t("price.title")}>
        <Fields
          rows={
            partnerPaid
              ? [[t("price.payment"), t("price.partnerPaid")]]
              : [
                  [t("price.dailyRate"), formatCents(format, c.price.dailyRateCents)],
                  ...(c.price.discount
                    ? ([
                        [
                          t("price.discount", { percent: c.price.discount.percent }),
                          formatCents(format, -c.price.discount.amountCents),
                        ],
                      ] as [string, ReactNode][])
                    : []),
                  ...(c.price.delivery
                    ? ([
                        [
                          c.price.delivery.km === null
                            ? t("price.delivery")
                            : t("price.deliveryKm", { km: c.price.delivery.km }),
                          formatCents(format, c.price.delivery.feeCents),
                        ],
                      ] as [string, ReactNode][])
                    : []),
                  // Options (D47): absent before schema 8.
                  ...(c.price.options ?? []).map((o): [string, ReactNode] => [
                    o.name,
                    <>
                      {formatCents(format, o.totalCents)}
                      <span className="text-muted block text-sm">
                        {o.unit === "RENTAL"
                          ? t("price.optionFlat")
                          : t("price.optionPerDay", {
                              days: c.period.daysBilled ?? 0,
                              amount: formatCents(format, o.dailyRateCents),
                            })}
                        {o.description && ` · ${o.description}`}
                      </span>
                    </>,
                  ]),
                  [
                    t("price.total"),
                    <>
                      <span className="font-semibold">
                        {c.period.endAt === null
                          ? t("price.totalAtReturn")
                          : formatCents(format, c.price.totalCents)}
                      </span>
                      <span className="text-muted block text-sm">{c.notes.totalNote}</span>
                    </>,
                  ],
                  [t("price.payment"), c.notes.paymentNote],
                  [
                    t("price.deposit"),
                    <>
                      {formatCents(format, c.price.depositCents)}
                      <span className="text-muted block text-sm">{c.notes.depositNote}</span>
                      {c.price.youngDriverDeposit && (
                        <span className="text-muted block text-sm">{t("price.youngDriver")}</span>
                      )}
                    </>,
                  ],
                  [t("price.cancellation"), c.notes.cancellationNote],
                ]
          }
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

      {/* Extra clauses of the document template, on top of the terms (schema 9, D61). */}
      {c.custom && c.custom.clauses.length > 0 && (
        <Block title={t("clauses.title")}>
          <div className="space-y-4">
            {c.custom.clauses.map((clause, i) => (
              <div key={i} className="space-y-1">
                <h3 className={SUBSECTION_TITLE}>{clause.title}</h3>
                <p className="max-w-prose text-sm whitespace-pre-line">{clause.text}</p>
              </div>
            ))}
          </div>
        </Block>
      )}
      {c.custom?.closing && (
        <p className="max-w-prose text-sm whitespace-pre-line">{c.custom.closing}</p>
      )}

      {/* The terms exactly as frozen, in the language the customer read them in. On screen
          behind one link, in a dialog (owner request); printed in full after the contract. */}
      <section lang={locale} className="space-y-3 border-t pt-8 print:hidden">
        <h2 className={SECTION_TITLE}>{c.terms.title}</h2>
        <p className="text-muted text-sm">{termsVersion}</p>
        <TermsDialog label={t("termsOpen")} title={c.terms.title} closeLabel={t("termsClose")}>
          {termsBody(false)}
        </TermsDialog>
      </section>
      <section lang={locale} className="hidden space-y-4 print:block print:break-before-page">
        <h2 className={SECTION_TITLE}>{c.terms.title}</h2>
        {termsBody(true)}
      </section>
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid space-y-4">
      <h2 className={SECTION_TITLE}>{title}</h2>
      {children}
    </section>
  );
}

function Fields({ title, rows }: { title?: string; rows: [string, ReactNode][] }) {
  return (
    <div className="space-y-2">
      {title && <h3 className={SUBSECTION_TITLE}>{title}</h3>}
      <dl className="border-t">
        {rows.map(([term, value]) => (
          // Label column + value column, both left-aligned: values can be legal notes.
          <div
            key={term}
            className="grid gap-x-5 gap-y-0.5 border-b py-2 sm:grid-cols-[minmax(7rem,40%)_1fr]"
          >
            <dt className={INFO_TERM}>{term}</dt>
            <dd className={`${INFO_VALUE} min-w-0`}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The contract as a card on a booking page: who has signed the current version, and one button
 * to it. Main button when it is this side's turn to sign (`side`), otherwise a quiet one.
 * `file` null: no contract for this booking (made before contracts were archived).
 */
export async function ContractCard({
  href,
  file,
  side,
  bare = false,
  docked = false,
}: {
  href: string;
  file: ContractFile | null;
  side: "customer" | "agency";
  /** Without the frame and the title: inside a step of the booking file. */
  bare?: boolean;
  /** The page's next step: on phones its button stays at the bottom of the screen. */
  docked?: boolean;
}) {
  const [t, format] = await Promise.all([getTranslations("Contract.card"), getFormatter()]);
  if (!file?.contract) return null;
  const { signatures, canSign } = file;
  const toSign = canSign && !signatures[side];
  const status = (who: "customer" | "agency") => {
    const s = signatures[who];
    return s ? (
      <span className="text-success inline-flex items-center gap-1.5 text-[0.9375rem] font-semibold">
        <LineIcon name="check" className="size-5" />
        {t("signedOn", { date: formatDateTime(format, s.signedAt) })}
      </span>
    ) : (
      <span
        className={`inline-flex items-center gap-1.5 text-[0.9375rem] font-semibold ${canSign ? "text-warning" : "text-muted"}`}
      >
        <LineIcon name="wait" className="size-5" />
        {t(canSign ? "toSign" : "notSigned")}
      </span>
    );
  };
  const content = (
    <>
      <dl className="grid gap-2 sm:grid-cols-2">
        {(["customer", "agency"] as const).map((who) => (
          <div key={who} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <dt className={INFO_TERM}>{t(who)}</dt>
            <dd className={INFO_VALUE}>{status(who)}</dd>
          </div>
        ))}
      </dl>
      <div className={docked ? PHONE_ACTION : ""}>
        <Link href={href} className={toSign ? BUTTON_PRIMARY : BUTTON_SECONDARY}>
          <LineIcon name="document" className="size-5" />
          {t(toSign ? `sign.${side}` : "open")}
        </Link>
      </div>
    </>
  );
  if (bare) return <div className="space-y-4">{content}</div>;
  return (
    <section
      aria-labelledby="contract-card"
      className="bg-background rounded-card shadow-card space-y-4 border p-4 sm:p-5"
    >
      <div className="space-y-1">
        <h2 id="contract-card" className={SECTION_TITLE}>
          {t("title")}
        </h2>
        <p className="text-muted text-sm">{t(toSign ? `intro.${side}` : "introDone")}</p>
      </div>
      {content}
    </section>
  );
}
