import "server-only";
import path from "node:path";
import { Font } from "@react-pdf/renderer";

// Fonts of the PDF documents (D61): the site's own, Poppins (text) and Barlow Condensed
// (titles), SIL Open Font License 1.1 (public/fonts/pdf/*-OFL.txt). Real TrueType files: the
// built-in Helvetica of PDF readers only knows Latin-1 and would drop "œ", "€" or a name in
// another script. Kept under public/ because the Docker image already ships that folder.

const FONT_DIR = path.join(process.cwd(), "public", "fonts", "pdf");

let registered = false;

/** Registers the fonts once per process. */
export function registerPdfFonts(): void {
  if (registered) return;
  Font.register({
    family: "Poppins",
    fonts: [
      { src: path.join(FONT_DIR, "Poppins-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONT_DIR, "Poppins-SemiBold.ttf"), fontWeight: 600 },
    ],
  });
  Font.register({
    family: "Barlow Condensed",
    src: path.join(FONT_DIR, "BarlowCondensed-Bold.ttf"),
    fontWeight: 700,
  });
  // No hyphenation: a cut licence number or reference would be misread.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}
