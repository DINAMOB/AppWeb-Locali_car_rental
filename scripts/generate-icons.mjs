// Icons from public/brand/app-icon.svg: browser tab, PWA manifest (src/app/manifest.ts) and iPhone
// (src/app/apple-icon.png). Rerun after editing the SVG: node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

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

// Browser tab: a tighter crop of the same drawing (a tab has no mask to leave room for, and the
// car must read at 16 px), as SVG (src/app/icon.svg) and as favicon.ico for older browsers, built
// from 16, 32 and 48 px PNGs (ICO files may hold PNG images since Windows Vista).
const tab = Buffer.from(svg.toString().replace('viewBox="0 0 512 512"', 'viewBox="64 66 384 384"'));
if (tab.equals(svg)) throw new Error("app-icon.svg: viewBox not found");
writeFileSync("src/app/icon.svg", tab);
console.log("src/app/icon.svg");
const sizes = [16, 32, 48];
const pngs = await Promise.all(
  sizes.map((size) => sharp(tab, { density: 300 }).resize(size, size).png().toBuffer()),
);
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = sizes.map((size, i) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size, 0); // width
  entry.writeUInt8(size, 1); // height
  entry.writeUInt16LE(1, 4); // colour planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(pngs[i].length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  return entry;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([header, ...entries, ...pngs]));
console.log("src/app/favicon.ico");
