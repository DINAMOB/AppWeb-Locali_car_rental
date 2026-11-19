// Home-screen icons from public/brand/app-icon.svg: PWA manifest (src/app/manifest.ts) and iPhone
// (src/app/apple-icon.png). Rerun after editing the SVG: node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdirSync, readFileSync } from "node:fs";

const svg = readFileSync("public/brand/app-icon.svg");
mkdirSync("public/icons", { recursive: true });
const out = [
  ["public/icons/icon-192.png", 192],
  ["public/icons/icon-512.png", 512],
  ["src/app/apple-icon.png", 180],
];
for (const [file, size] of out) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(file);
  console.log(file);
}
