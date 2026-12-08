// Renders a fixture page the way the Classic pin reads it, and counts the pixels two renders do not share.
// A render is a full-page PNG at device scale 1 with reduced motion, after the page's fonts are ready.

import { SECTIONS_1_1 } from "../../src/commands/add.mjs";

// The pin covers the sections of 1.1.
export const PIN_PIECES = SECTIONS_1_1;
export const PIN_WIDTHS = [1440, 390];
export const PIN_HEIGHT = 900;
// The share of pixels today's render may differ in from a 1.1 PNG (our claim): at most 0.5%. Against the 1.1 page,
// rendered by the same browser in the same run, no pixel may differ.
export const PIN_TOLERANCE = 0.005;
// The break variant pages of the six, pinned against the 1.1 pages only (no PNG).
export const PIN_VARIANTS = ["cta--cta-quiet", "gallery--gallery-wall", "hero--hero-bleed", "hero--hero-standoff", "offer--offer-equals", "proof--proof-duotone", "testimonial--testimonial-punch"];

// Every default page the pin covers, light and dark, as { page, width, png }: page is the fixture file name.
export function pinCases() {
  const out = [];
  for (const id of PIN_PIECES) {
    for (const page of [`${id}.html`, `${id}.dark.html`]) {
      for (const width of PIN_WIDTHS) out.push({ page, width, png: `${page.replace(/\.html$/, "")}.${width}.png` });
    }
  }
  return out;
}

// Every variant page the pin covers, light and dark, as { page, width }.
export function variantPinCases() {
  const out = [];
  for (const id of PIN_VARIANTS) {
    for (const page of [`${id}.html`, `${id}.dark.html`]) for (const width of PIN_WIDTHS) out.push({ page, width });
  }
  return out;
}

export async function shoot(browser, url, width) {
  const context = await browser.newContext({ viewport: { width, height: PIN_HEIGHT }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return await page.screenshot({ fullPage: true, animations: "disabled", caret: "hide" });
  } finally {
    await context.close();
  }
}

// { width, height } of each PNG and the number of pixels that differ in any channel; differ is null when the
// sizes differ.
export async function pixelDiff(browser, a, b) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    return await page.evaluate(
      async ([x, y]) => {
        const read = async (b64) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0);
          return { width: canvas.width, height: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
        };
        const [p, q] = [await read(x), await read(y)];
        const sizes = { a: [p.width, p.height], b: [q.width, q.height] };
        if (p.width !== q.width || p.height !== q.height) return { ...sizes, pixels: p.width * p.height, differ: null };
        let differ = 0;
        for (let i = 0; i < p.data.length; i += 4) {
          if (p.data[i] !== q.data[i] || p.data[i + 1] !== q.data[i + 1] || p.data[i + 2] !== q.data[i + 2] || p.data[i + 3] !== q.data[i + 3]) differ++;
        }
        return { ...sizes, pixels: p.width * p.height, differ };
      },
      [Buffer.from(a).toString("base64"), Buffer.from(b).toString("base64")],
    );
  } finally {
    await context.close();
  }
}
