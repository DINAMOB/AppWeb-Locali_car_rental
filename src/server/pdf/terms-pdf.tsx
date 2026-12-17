import "server-only";
import { Document, Text } from "@react-pdf/renderer";
import type { Locale } from "@/i18n/routing";
import { PDF_ACCENTS, type DocumentTemplateContent } from "@/lib/document-template";
import { TermsSections } from "./contract-pdf";
import { PdfPage } from "./layout";
import { styles } from "./styles";
import { pdfFormatter, pdfText, pdfTranslator } from "./text";

/**
 * The rental terms (CGL) as a PDF: those frozen in a booking's contract (attached to the
 * confirmation), or those in force (admin preview). Plain text, tags already reduced.
 */
export function TermsPdf({
  title,
  version,
  date,
  sections,
  template,
  locale,
  sample = false,
}: {
  title: string;
  version: string;
  /** YYYY-MM-DD. */
  date: string;
  sections: { key: string; title: string; paragraphs: string[] }[];
  template: DocumentTemplateContent;
  locale: Locale;
  sample?: boolean;
}) {
  const t = pdfTranslator(locale, "Contract");
  const f = pdfFormatter(locale);
  const accent = PDF_ACCENTS[template.accent];
  return (
    <Document title={title} language={locale}>
      <PdfPage template={template} locale={locale} sample={sample}>
        <Text style={[styles.title, { color: accent.text }]}>{pdfText(title)}</Text>
        <Text style={[styles.muted, styles.small, styles.paragraph]}>
          {t("termsVersion", { version, date: f.dateLong(new Date(date)) })}
        </Text>
        <TermsSections sections={sections} accent={accent.text} />
      </PdfPage>
    </Document>
  );
}
