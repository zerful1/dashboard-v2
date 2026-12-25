import { fileURLToPath } from "node:url";
import { wideScene } from "./logo.mjs";

/**
 * Writes the page behind public/og.png, the picture shown for a shared link and in a phone's own search (index.html's
 * og:image): the logo's scene, wide, and the name. Rendered at exactly 1200 × 630, from the repository root:
 *
 *   npx tsx client/scripts/og-image.mts > og.html
 *   npx playwright screenshot --browser webkit --viewport-size "1200, 630" og.html client/public/og.png
 *
 * Then delete og.html, and give og:image the new picture's `?v=`, which linkPreview.test.ts works out.
 */

const [W, H] = [1200, 630];
const FONT = new URL("../../node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2", import.meta.url);

console.log(`<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Mona; src: url("file://${fileURLToPath(FONT).replace(/\\/g, "/").replace(/^(?!\/)/, "/")}"); font-weight: 200 900; font-stretch: 75% 125%; }
html, body { margin: 0; background: #000; overflow: hidden; }
svg { display: block; }
text { font: 900 100px Mona; font-stretch: 125%; letter-spacing: -0.02em; }
</style><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
${wideScene(W, H)}
<text x="60" y="148" fill="#fff">Dashboard</text>
</svg>`);
