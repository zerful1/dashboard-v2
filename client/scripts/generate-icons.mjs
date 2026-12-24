import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { icon, maskableIcon, tabIcon } from "./logo.mjs";

/** Draws every icon from logo.mjs (`node client/scripts/generate-icons.mjs`); the results are committed. */

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), "../public");

writeFileSync(resolve(PUBLIC, "favicon.svg"), tabIcon());
console.log("wrote favicon.svg");

const PNGS = [
  ["apple-touch-icon.png", icon(), 180],
  ["icon-192.png", icon(), 192],
  ["icon-512.png", icon(), 512],
  ["icon-maskable-512.png", maskableIcon(), 512],
];

for (const [name, svg, size] of PNGS) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(resolve(PUBLIC, name));
  console.log(`wrote ${name} (${size}x${size})`);
}
