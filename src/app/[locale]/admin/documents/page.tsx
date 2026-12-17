import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getLocale, getMessages, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { ConsolePageHead, PANEL, PANEL_BODY } from "@/components/admin/console-panel";
import {
  DocumentTemplateEditor,
  type TemplateFormValues,
} from "@/components/admin/document-template-editor";
import { DataTable } from "@/components/data-table";
import { Field } from "@/components/field";
import { Loading } from "@/components/loading";
import { pickTab, TabLinks } from "@/components/tab-links";
import { ACTION_LINK, BUTTON_SECONDARY, FIELD_CONTROL, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { BOOKING_REFERENCE_PATTERN } from "@/lib/booking-reference";
import { formatDateTime } from "@/lib/date-format";
import {
  TEMPLATE_FIELDS,
  toClausesMarkup,
  type DocumentTemplateContent,
} from "@/lib/document-template";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { getBookingDocuments } from "@/server/booking-documents";
import { getCurrentDocumentTemplate, listDocumentTemplates } from "@/server/document-templates";
import { publishDocumentTemplateAction, resendDocumentAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("DocumentsAdmin");
  return { title: t("title") };
}

// PDF documents (LEGAL right, D61): the look and wording of contracts and invoices (versioned:
// an issued document keeps the version in force at its date), and a booking's documents as PDF,
// sent again on demand. Issued documents are corrected elsewhere: credit note or amendment.
export default async function AdminDocumentsPage({
  searchParams,
}: PageProps<"/[locale]/admin/documents">) {
  const t = await getTranslations("DocumentsAdmin");
  return (
    <section className="max-w-4xl space-y-5">
      <ConsolePageHead title={t("title")} description={t("intro")} />
      <Suspense fallback={<Loading />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const TABS = ["look", "contract", "booking", "history"] as const;

async function Content({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/documents">["searchParams"];
}) {
  await requireAdmin("LEGAL");
  const [{ tab: asked, saved, reference }, t] = await Promise.all([
    searchParams,
    getTranslations("DocumentsAdmin"),
  ]);
  const tab = pickTab(asked, TABS);
  return (
    <div className="space-y-5">
      <TabLinks
        look="pills"
        label={t("title")}
        current={tab}
        tabs={TABS.map((k) => ({
          key: k,
          label: t(`tabs.${k}`),
          href: k === "look" ? "/admin/documents" : `/admin/documents?tab=${k}`,
        }))}
      />
      {saved === "1" && (tab === "look" || tab === "contract") && (
        <p role="status" className={`${PANEL} border-l-success border-l-4 px-4 py-3 font-medium`}>
          {t("saved")}
        </p>
      )}
      {tab === "look" || tab === "contract" ? (
        <Editor section={tab} />
      ) : tab === "booking" ? (
        <BookingDocuments reference={typeof reference === "string" ? reference : ""} />
      ) : (
        <History />
      )}
    </div>
  );
}

/** The version in force as the editor's fields (parseTemplateForm reads them back). */
function toFormValues(content: DocumentTemplateContent): TemplateFormValues {
  const values: TemplateFormValues = {
    [TEMPLATE_FIELDS.logo]: content.logo,
    [TEMPLATE_FIELDS.accent]: content.accent,
    [TEMPLATE_FIELDS.contact]: content.contact,
    [TEMPLATE_FIELDS.note]: "",
  };
  for (const field of TEMPLATE_FIELDS.localized) {
    for (const lang of ["fr", "en"] as const) values[`${field}.${lang}`] = content[field][lang];
  }
  for (const lang of ["fr", "en"] as const) {
    values[`${TEMPLATE_FIELDS.clauses}.${lang}`] = toClausesMarkup(content.clauses[lang]);
  }
  return values;
}

async function Editor({ section }: { section: "look" | "contract" }) {
  await requireAdmin("LEGAL");
  await connection();
  const [t, format, locale, { DocumentsAdmin }, current, versions] = await Promise.all([
    getTranslations("DocumentsAdmin"),
    getFormatter(),
    getLocale(),
    getMessages(),
    getCurrentDocumentTemplate(),
    listDocumentTemplates(),
  ]);
  const latest = versions.find((v) => v.version === current.version);
  return (
    <div className="space-y-5">
      <p className="text-muted text-sm">
        {latest
          ? t("current", {
              version: latest.version,
              date: formatDateTime(format, latest.publishedAt),
              name: latest.publishedByName,
            })
          : t("builtIn")}{" "}
        {t("frozen")}
      </p>
      {/* The editor is a Client Component: only its own texts go to the browser. */}
      <NextIntlClientProvider messages={{ DocumentsAdmin }}>
        <DocumentTemplateEditor
          // A new version reloads the editor with what was published.
          key={current.version ?? 0}
          action={publishDocumentTemplateAction.bind(null, locale)}
          section={section}
          initial={toFormValues(current.content)}
          pageLocale={locale}
        />
      </NextIntlClientProvider>
    </div>
  );
}

/** Address of a PDF of the staff route (not a page: a plain link, no locale prefix). */
function pdfHref(
  kind: "contract" | "terms" | "invoice",
  id: string,
  opts: { download?: boolean; variant?: "email"; locale?: Locale } = {},
) {
  const query = new URLSearchParams();
  if (opts.variant) query.set("variant", opts.variant);
  if (opts.locale) query.set("locale", opts.locale);
  if (opts.download) query.set("download", "1");
  const qs = query.toString();
  return `/api/admin/documents/${kind}/${id}${qs ? `?${qs}` : ""}`;
}

type PdfLabels = {
  view: string;
  download: string;
  emailVariant: string;
  viewIn: Record<Locale, string>;
};

/**
 * View (new tab) and download links of one PDF. `full`: the contract with the licence and
 * identity data (Réservations right only), plus the e-mail variant; otherwise the contract
 * opens as e-mailed. `locales`: one link per language (an invoice sent to the SAV partner is
 * written in the language of the staff member who sent it).
 */
function PdfLinks({
  kind,
  id,
  full = false,
  locales = false,
  labels,
}: {
  kind: "contract" | "terms" | "invoice";
  id: string;
  full?: boolean;
  locales?: boolean;
  labels: PdfLabels;
}) {
  const variant = kind === "contract" && !full ? "email" : undefined;
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      <a
        href={pdfHref(kind, id, { variant })}
        target="_blank"
        rel="noopener"
        className={ACTION_LINK}
      >
        {labels.view}
      </a>
      <a href={pdfHref(kind, id, { variant, download: true })} className={ACTION_LINK}>
        {labels.download}
      </a>
      {kind === "contract" && full && (
        <a
          href={pdfHref(kind, id, { variant: "email" })}
          target="_blank"
          rel="noopener"
          className={ACTION_LINK}
        >
          {labels.emailVariant}
        </a>
      )}
      {locales &&
        routing.locales.map((l) => (
          <a
            key={l}
            href={pdfHref(kind, id, { locale: l })}
            target="_blank"
            rel="noopener"
            className={ACTION_LINK}
          >
            {labels.viewIn[l]}
          </a>
        ))}
    </span>
  );
}

/** A booking's documents by its reference: PDFs, sending again, where to correct them. */
async function BookingDocuments({ reference: raw }: { reference: string }) {
  await requireAdmin("LEGAL");
  await connection();
  const [t, ta, format, locale, { can }] = await Promise.all([
    getTranslations("DocumentsAdmin.booking"),
    getTranslations("Admin"),
    getFormatter(),
    getLocale(),
    getAdminAccess(),
  ]);
  const reference = raw.trim().toUpperCase();
  const valid = BOOKING_REFERENCE_PATTERN.test(reference);
  const file = valid ? await getBookingDocuments(reference) : null;
  const labels: PdfLabels = {
    view: t("view"),
    download: t("download"),
    emailVariant: t("emailVariant"),
    viewIn: { fr: t("viewIn.fr"), en: t("viewIn.en") },
  };
  // The invoice sendInvoiceToCustomer / sendPartnerInvoice send: the rental's, not an extension's.
  const mainInvoice = file?.invoices.find(
    (i) => i.kind === "INVOICE" && !i.extensionId && !i.voidedAt,
  );

  return (
    <div className="space-y-5">
      {/* GET form: the reference stays in the URL. */}
      <form className={`${PANEL_BODY} flex flex-wrap items-end gap-4`}>
        <input type="hidden" name="tab" value="booking" />
        <Field label={t("lookup")} className="w-60">
          <input
            name="reference"
            defaultValue={raw}
            required
            autoCapitalize="characters"
            placeholder={t("lookupPlaceholder")}
            className={`${FIELD_CONTROL} uppercase`}
          />
        </Field>
        <button type="submit" className={BUTTON_SECONDARY}>
          {t("search")}
        </button>
      </form>

      <p role="note" className={`${PANEL} border-l-info border-l-4 px-4 py-3 text-sm`}>
        {t("frozenNotice")}
      </p>

      {raw && !file && (
        <p role="status" className={`${PANEL} text-muted p-6 text-center`}>
          {t("notFound", { reference: raw.trim() })}
        </p>
      )}

      {file && (
        <>
          <section className={`${PANEL_BODY} space-y-3`}>
            <h2 className={SECTION_TITLE}>
              <Link href={`/admin/bookings/${file.id}`} className="text-link underline">
                {file.reference}
              </Link>{" "}
              <span className="text-muted text-base font-normal">{file.customerName}</span>
            </h2>
            {!file.canEmail && <p className="text-muted text-sm">{t("noEmail")}</p>}
          </section>

          <section className={`${PANEL_BODY} space-y-3`}>
            <h2 className={SECTION_TITLE}>{t("contract")}</h2>
            {file.contract ? (
              <>
                <p>
                  {t("contractLine", {
                    number: file.contract.number,
                    date: formatDateTime(format, file.contract.createdAt),
                  })}
                  {" · "}
                  {t("amendments", { count: file.contract.amendments })}
                  {" · "}
                  {t(
                    file.contract.signedByCustomer && file.contract.signedByAgency
                      ? "signedBoth"
                      : file.contract.signedByCustomer
                        ? "signedCustomer"
                        : file.contract.signedByAgency
                          ? "signedAgency"
                          : "unsigned",
                  )}
                </p>
                <PdfLinks kind="contract" id={file.id} full={can("BOOKINGS")} labels={labels} />
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="text-muted text-sm">{t("terms")}</span>
                  <PdfLinks kind="terms" id={file.id} labels={labels} />
                </p>
                <div className="flex flex-wrap items-center gap-4 border-t pt-3">
                  {file.canEmail && (
                    <ActionButton
                      label={t("resendContract")}
                      doneLabel={t("resent")}
                      action={resendDocumentAction.bind(null, file.id, "contract", locale)}
                    />
                  )}
                  {can("BOOKINGS") ? (
                    <Link href={`/admin/bookings/${file.id}/contract`} className={ACTION_LINK}>
                      {t("amendContract")}
                    </Link>
                  ) : (
                    <span className="text-muted text-sm">
                      {t("needRight", { right: ta("permission.BOOKINGS") })}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p className="text-muted">{t("noContract")}</p>
            )}
          </section>

          <section className={`${PANEL_BODY} space-y-3`}>
            <h2 className={SECTION_TITLE}>{t("invoices")}</h2>
            {file.invoices.length === 0 ? (
              <p className="text-muted">{t("noInvoice")}</p>
            ) : (
              <DataTable
                headers={[
                  t("columns.number"),
                  t("columns.kind"),
                  { label: t("columns.date"), hideBelow: "sm" },
                  { label: t("columns.pdf"), srOnly: true },
                ]}
                rows={file.invoices.map((i) => [
                  <span key="n" className="font-mono text-sm">
                    {i.number}
                  </span>,
                  <span key="k">
                    {t(i.kind === "INVOICE" ? "kindInvoice" : "kindCredit")}
                    {i.voidedAt && <span className="text-muted block text-sm">{t("voided")}</span>}
                  </span>,
                  formatDateTime(format, i.issuedAt),
                  <PdfLinks
                    key="l"
                    kind="invoice"
                    id={i.id}
                    locales={file.billedToPartner}
                    labels={labels}
                  />,
                ])}
              />
            )}
            <div className="flex flex-wrap items-center gap-4 border-t pt-3">
              {mainInvoice &&
                (file.billedToPartner ? (
                  <ActionButton
                    label={t("resendPartner")}
                    doneLabel={t("resent")}
                    action={resendDocumentAction.bind(null, file.id, "partnerInvoice", locale)}
                  />
                ) : (
                  file.canEmail && (
                    <ActionButton
                      label={t("resendInvoice")}
                      doneLabel={t("resent")}
                      action={resendDocumentAction.bind(null, file.id, "invoice", locale)}
                    />
                  )
                ))}
              {/* The correction sits in the booking file: Réservations to open it, Paiements to act. */}
              {mainInvoice &&
                (can("PAYMENTS") && can("BOOKINGS") ? (
                  <Link
                    href={`/admin/bookings/${file.id}?correct=invoice#correct-invoice`}
                    className={ACTION_LINK}
                  >
                    {t("correctInvoice")}
                  </Link>
                ) : (
                  <span className="text-muted text-sm">
                    {t("needRight", {
                      right: ta(can("PAYMENTS") ? "permission.BOOKINGS" : "permission.PAYMENTS"),
                    })}
                  </span>
                ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** Every published version; each previews on a fictitious contract or invoice. */
async function History() {
  await requireAdmin("LEGAL");
  await connection();
  const [t, format, locale, versions] = await Promise.all([
    getTranslations("DocumentsAdmin.history"),
    getFormatter(),
    getLocale(),
    listDocumentTemplates(),
  ]);
  if (versions.length === 0) {
    return <p className={`${PANEL} text-muted p-6 text-center`}>{t("empty")}</p>;
  }
  return (
    <DataTable
      headers={[
        t("columns.version"),
        t("columns.date"),
        { label: t("columns.by"), hideBelow: "sm" },
        { label: t("columns.note"), hideBelow: "md" },
        t("columns.preview"),
      ]}
      rows={versions.map((v) => [
        v.version,
        formatDateTime(format, v.publishedAt),
        v.publishedByName,
        v.note ?? "",
        <span key="p" className="flex flex-wrap gap-x-4 gap-y-1">
          {(["contract", "invoice"] as const).map((kind) => (
            <a
              key={kind}
              href={`/api/admin/documents/template/${v.version}?kind=${kind}&locale=${locale}`}
              target="_blank"
              rel="noopener"
              className={ACTION_LINK}
            >
              {t(`preview.${kind}`)}
            </a>
          ))}
        </span>,
      ])}
    />
  );
}
