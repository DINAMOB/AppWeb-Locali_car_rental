// Text recognition of the partner's order form (SAV, D40) runs in the browser with tesseract.js.
// Its worker, engine and French data are served by the site itself (public/ocr, not committed):
// nothing is fetched from a CDN, no photo leaves the device. Run before dev and build.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkg = (name) => dirname(require.resolve(`${name}/package.json`));
const out = join(process.cwd(), "public", "ocr");
mkdirSync(join(out, "lang"), { recursive: true });

copyFileSync(join(pkg("tesseract.js"), "dist", "worker.min.js"), join(out, "worker.min.js"));
for (const variant of ["lstm", "simd-lstm", "relaxedsimd-lstm"]) {
  const file = `tesseract-core-${variant}.wasm.js`;
  copyFileSync(join(pkg("tesseract.js-core"), file), join(out, file));
}
copyFileSync(
  join(pkg("@tesseract.js-data/fra"), "4.0.0_best_int", "fra.traineddata.gz"),
  join(out, "lang", "fra.traineddata.gz"),
);
console.log("OCR files copied to public/ocr");
