import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Image, Page, Path, Svg, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import { PDF_ACCENTS, type DocumentTemplateContent } from "@/lib/document-template";
import { DRAWING_HEIGHT, DRAWING_WIDTH, parseDrawing } from "@/lib/signature-drawing";
import { PDF_COLORS, styles } from "./styles";
import { pdfText, pdfTranslator } from "./text";

const BRAND_DIR = path.join(process.cwd(), "public", "brand");

/**
 * The logos as bytes, read once: react-pdf takes a Windows path ("C:\\…") for a URL and would
 * leave the header empty.
 */
const logos = new Map<string, Buffer>();
export function logo(name: "logo.png" | "logo-dark.png"): { data: Buffer; format: "png" } {
  let data = logos.get(name);
  if (!data) {
    data = readFileSync(path.join(BRAND_DIR, name));
    logos.set(name, data);
  }
  return { data, format: "png" };
}

/**
 * One A4 page flow with the template's header and footer repeated on every page (D61): logo,
 * agency contact block and accent rule on top; legal mentions, document number and page count
 * at the bottom.
 */
export function PdfPage({
  template,
  locale,
  number,
  sample = false,
  header = true,
  children,
}: {
  template: DocumentTemplateContent;
  locale: Locale;
  /** CTR-…, F-…: printed in the footer of every page. */
  number?: string;
  /** Admin preview with fictitious data: says so at the top. */
  sample?: boolean;
  /** false: no repeated header band, the document draws its own top (invoice layout, 2026-12-24). */
  header?: boolean;
  children: ReactNode;
}) {
  const t = pdfTranslator(locale, "Pdf");
  const dark = template.logo === "dark";
  const footer = template.footer[locale].trim();
  const contact = template.contact.trim();
  return (
    <Page
      size="A4"
      style={[styles.page, pageMargins(contact, footer), header ? {} : { paddingTop: 40 }]}
      wrap
    >
      {header && (
        <View
          fixed
          style={[
            styles.header,
            dark ? styles.headerDark : {},
            { borderBottomWidth: 2, borderBottomColor: PDF_ACCENTS[template.accent].rule },
          ]}
        >
          {template.logo === "none" ? (
            <View />
          ) : (
            // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, not an HTML img.
            <Image style={styles.logo} src={logo(dark ? "logo-dark.png" : "logo.png")} />
          )}
          {contact && (
            <Text style={[styles.contact, dark ? styles.contactOnDark : {}]}>
              {pdfText(contact)}
            </Text>
          )}
        </View>
      )}
      <View fixed style={styles.footer}>
        {footer && <Text>{pdfText(footer)}</Text>}
        <Text style={styles.mono}>{number ?? " "}</Text>
      </View>
      {/* Its own fixed element: a `render` text nested in a view is dropped by react-pdf. */}
      <Text
        fixed
        style={styles.pageNumber}
        render={({ pageNumber, totalPages }) => t("page", { page: pageNumber, total: totalPages })}
      />
      {sample && <Text style={styles.sample}>{t("sample.notice")}</Text>}
      {children}
    </Page>
  );
}

/** Lines a text takes at about `perLine` characters a line (on the high side: Poppins at 7.5 pt). */
function estimatedLines(text: string, perLine: number): number {
  if (!text) return 0;
  return text
    .split(/\r?\n/)
    .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

/**
 * Top and bottom margins of the body, from the header and footer actually drawn: both are fixed
 * and absolutely positioned, so a long contact block or legal footer (written by an admin) would
 * otherwise be drawn over the text. Never less than the default margins.
 */
export function pageMargins(contact: string, footer: string) {
  // Header: 24 pt above, the logo (28 pt) or the contact lines (7.5 pt x 1.35), 10 pt below and
  // the 2 pt accent rule; then a gap before the body.
  const header = 24 + Math.max(28, estimatedLines(contact, 60) * 10.2) + 12;
  // Footer: 24 pt from the bottom, the rule and 6 pt, the legal lines (~11.25 pt each, beside the
  // page number: about 90 characters a line), the document number line; then a gap.
  const footerHeight = 24 + 6.5 + estimatedLines(footer, 90) * 11.5 + 12;
  return {
    paddingTop: Math.max(96, Math.ceil(header + 20)),
    paddingBottom: Math.max(72, Math.ceil(footerHeight + 18)),
  };
}

/** A drawn signature, checked again (parseDrawing) before it goes into the document. */
export function Signature({ drawing }: { drawing: string | null }) {
  const d = parseDrawing(drawing);
  if (!d) return null;
  return (
    <Svg viewBox={`0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`} style={{ width: 150, height: 60 }}>
      <Path
        d={d}
        stroke={PDF_COLORS.ink}
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

/** Title of a block, in the template's accent colour. */
export function SectionTitle({ accent, children }: { accent: string; children: string }) {
  return (
    <Text style={[styles.sectionTitle, { color: accent }]} minPresenceAhead={40}>
      {children}
    </Text>
  );
}

/** Above this length a text value may run onto the next page: an unbreakable row taller than
 * the space left would overflow the page and lose its end. */
const UNBREAKABLE_MAX = 300;

/**
 * Label / value rows, the PDF twin of the web page's <dl>. A short row stays in one piece; a
 * long one (or every row when `breakable`, for free texts such as an amendment's clause) may
 * break across pages.
 */
export function Rows({
  rows,
  breakable = false,
}: {
  rows: [string, ReactNode][];
  breakable?: boolean;
}) {
  return (
    <View>
      {rows.map(([term, value], i) => (
        <View
          key={i}
          style={styles.row}
          wrap={breakable || (typeof value === "string" && value.length > UNBREAKABLE_MAX)}
        >
          <Text style={styles.rowTerm}>{term}</Text>
          <View style={styles.rowValue}>
            {typeof value === "string" ? <Text>{value}</Text> : value}
          </View>
        </View>
      ))}
    </View>
  );
}
