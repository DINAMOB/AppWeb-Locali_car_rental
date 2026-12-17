import "server-only";
import { StyleSheet } from "@react-pdf/renderer";

// Look of the PDF documents (D61), from the charter (docs/charte-graphique.md): white page, ink
// text, Poppins, titles in Barlow Condensed capitals. Colours are the charter's hex values: a PDF
// has no CSS tokens and no dark mode.

export const PDF_COLORS = {
  ink: "#1E2A36",
  muted: "#5D666E",
  rule: "#E8EAED",
  mist: "#F4F5F7",
  danger: "#A3231A",
} as const;

export const styles = StyleSheet.create({
  page: {
    paddingTop: 96,
    paddingBottom: 72,
    paddingHorizontal: 40,
    fontFamily: "Poppins",
    fontSize: 9.5,
    // No lineHeight here: Poppins' own metrics already give ~1.5, and a line height on the page
    // makes react-pdf drop the page number (a `render` text).
    color: PDF_COLORS.ink,
  },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 40,
    paddingTop: 24,
    paddingBottom: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerDark: { backgroundColor: PDF_COLORS.ink },
  logo: { height: 28 },
  contact: { fontSize: 7.5, color: PDF_COLORS.muted, textAlign: "right", lineHeight: 1.35 },
  contactOnDark: { color: PDF_COLORS.rule },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 40,
    right: 40,
    borderTopWidth: 0.5,
    borderTopColor: PDF_COLORS.rule,
    paddingTop: 6,
    // Room for the page number, drawn on the right of the last line.
    paddingRight: 60,
    fontSize: 7.5,
    color: PDF_COLORS.muted,
  },
  pageNumber: {
    position: "absolute",
    bottom: 24,
    // Both sides: the text is empty when the page is first laid out, a width is needed.
    left: 40,
    right: 40,
    textAlign: "right",
    fontSize: 7.5,
    color: PDF_COLORS.muted,
  },
  title: {
    fontFamily: "Barlow Condensed",
    fontWeight: 700,
    fontSize: 22,
    textTransform: "uppercase",
    lineHeight: 1.1,
  },
  sectionTitle: {
    fontFamily: "Barlow Condensed",
    fontWeight: 700,
    fontSize: 13,
    textTransform: "uppercase",
    marginTop: 14,
    marginBottom: 6,
  },
  subTitle: { fontWeight: 600, fontSize: 10, marginBottom: 4 },
  mono: { fontFamily: "Courier", fontSize: 9.5 },
  muted: { color: PDF_COLORS.muted },
  small: { fontSize: 8 },
  strong: { fontWeight: 600 },
  danger: { color: PDF_COLORS.danger },
  paragraph: { marginBottom: 6 },
  note: { borderLeftWidth: 2, paddingLeft: 8, paddingVertical: 3, marginBottom: 6 },
  row: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: PDF_COLORS.rule,
    paddingVertical: 3,
  },
  rowTerm: { width: "38%", paddingRight: 8, color: PDF_COLORS.muted },
  rowValue: { width: "62%" },
  columns: { flexDirection: "row", gap: 20 },
  column: { flex: 1 },
  sample: {
    marginBottom: 10,
    padding: 6,
    backgroundColor: PDF_COLORS.mist,
    textAlign: "center",
    fontWeight: 600,
  },
});
