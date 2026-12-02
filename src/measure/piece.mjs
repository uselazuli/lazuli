import fs from "node:fs/promises";
import path from "node:path";
import { waitForAnimations } from "../browser.mjs";
import { ASSET_RUN_CAP_MS, loadAssetBytes, withinCap } from "./asset.mjs";
import { restOff, restOn } from "./at-rest.mjs";
import { FONT_WAIT_MS, measureType, nameMatches } from "./type.mjs";
import { sameTarget } from "../project/match.mjs";

let compositionScript;

const TYPE_OF_EXT = { ".png": "image/png", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
// The sizes a favicon.ico holds, in order, when the piece was rendered at them (16 and 32 required).
const ICO_SIZES = [16, 32, 48];

const noBrand = (label, what, example) =>
  `LAZULI.md has no Brand ${label} lines, so ${what} not checked; add lines such as "${example}" under ## Brand.`;
const plural = (n, one, many) => (n === 1 ? one : many);
const RASTER_NOTE = "A raster piece is read for its size only; colors, fonts and the symbol are read from its HTML template.";

// Renders a piece at one declared size (ctx.size). An HTML piece is opened as a page in its own context at that
// canvas, device scale 1, read at rest (finite animations waited for and finished, endless ones stopped) and
// written to <dir>/<w>x<h>.png; its colors, rendered font families and symbol references are compared with the
// Brand tokens by exact match. A raster piece is read for its size only.
export async function measurePiece(asset, ctx) {
  const { browser, size } = ctx;
  const { width, height } = size;
  const base = { width, height, raster: asset.raster === true };
  const cap = ctx.capMs ?? ASSET_RUN_CAP_MS;
  const what = `The piece measure at ${width}x${height}`;
  if (base.raster) {
    const { bytes, type } = await loadAssetBytes(asset, browser);
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    return withinCap(context, cap, what, () => measureRaster(asset, context, base, bytes, type));
  }
  compositionScript ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  return withinCap(context, cap, what, () => readPiece(asset, ctx, base, context));
}

// The HTML piece read in its own context (closed by the caller).
async function readPiece(asset, ctx, base, context) {
  const { cwd = process.cwd(), brand, dir } = ctx;
  const { width, height } = base;
  const notes = [];
  let page = null;
  let rested = false;
  try {
    page = await context.newPage();
    await page.goto(asset.url, { waitUntil: "load" });
    await page.evaluate(
      (cap) => Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, cap))]),
      FONT_WAIT_MS,
    );
    await waitForAnimations(page);
    await page.evaluate(restOn());
    rested = true;
    const read = await page.evaluate(`(${compositionScript})(${JSON.stringify({ read: "piece", keepPinned: true })}, null)`);
    const type = await measureType(page);
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${width}x${height}.png`);
    await page.screenshot({ type: "png", path: file, clip: { x: 0, y: 0, width, height } });

    const colors = read.colors;
    const brandHexes = new Set((brand?.colors ?? []).map((c) => c.hex));
    let offBrand = null;
    if (brandHexes.size === 0) notes.push(noBrand("Color", "the palette was", "- Color: ink #1a1a1a"));
    else offBrand = colors.filter((c) => !brandHexes.has(c.hex));
    if (colors.length === 0) notes.push("No color was read from the piece.");
    if (read.unread > 0) {
      notes.push(`${read.unread} paint ${plural(read.unread, "value was", "values were")} not read: not a color (such as a url() paint server).`);
    }
    if (read.images > 0) notes.push(`${read.images} ${plural(read.images, "image was", "images were")} not read for color.`);

    const families = type.families.map((f) => f.family);
    const fonts = (brand?.fonts ?? []).map((f) => f.name);
    let offBrandFonts = null;
    if (fonts.length === 0) notes.push(noBrand("Font", "the fonts were", "- Font: Inter"));
    else offBrandFonts = families.filter((f) => !fonts.some((b) => nameMatches(b, [f])));
    if (families.length === 0) notes.push("The piece renders no text, so its fonts were not checked.");
    notes.push(...type.notes);

    // null: no Brand symbol to look for; file null: the Brand has symbols and none is shown.
    const symbols = brand?.symbols ?? [];
    let symbol = null;
    if (symbols.length === 0) {
      notes.push(noBrand("Symbol", "the symbol was", "- Symbol: brand/symbol.svg"));
    } else {
      symbol = { file: null, url: null, selector: null, px: null };
      for (const r of read.symbolRefs.filter((x) => /^(https?|file):/i.test(x.url))) {
        const s = symbols.find((x) => sameTarget(x.file, r.url, cwd));
        if (s) {
          symbol = { file: s.file, url: r.url, selector: r.selector, px: +r.px.toFixed(1) };
          break;
        }
      }
    }

    return {
      ...base,
      natural: null,
      overflow: read.overflow,
      colors,
      offBrand,
      families,
      offBrandFonts,
      symbol,
      images: read.images,
      written: [file],
      notes,
    };
  } finally {
    if (rested) await page.evaluate(restOff()).catch(() => {});
  }
}

// A raster piece: its bytes drawn in an <img> on a blank page (every request aborted) for the natural size, in
// its own context (closed by the caller).
async function measureRaster(asset, context, base, bytes, type) {
  const mime = String(type ?? "").split(";")[0].trim().toLowerCase() || TYPE_OF_EXT[asset.ext] || "";
  const url = `data:${mime};base64,${bytes.toString("base64")}`;
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  const natural = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  }, url);
  return {
    ...base,
    natural,
    overflow: null,
    colors: null,
    offBrand: null,
    families: null,
    offBrandFonts: null,
    symbol: null,
    images: null,
    written: [],
    notes: [RASTER_NOTE],
  };
}

// Bits per pixel of a PNG from its IHDR (bit depth at byte 24 times the channels of the color type at byte
// 25): a screenshot without alpha is 8-bit RGB, 24.
const PNG_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
export function pngBits(png) {
  return png.readUInt8(24) * (PNG_CHANNELS[png.readUInt8(25)] ?? 0);
}

// An ICO file holding PNG images: ICONDIR (reserved 0, type 1, count), one 16-byte entry per image (width
// and height, 0 for 256; color count 0; reserved 0; planes 1; bit count of the embedded PNG; byte size;
// offset), then the PNG bytes in the same order. All numbers little-endian.
export function writeIco(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, png }, i) => {
    const o = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, o);
    head.writeUInt8(size >= 256 ? 0 : size, o + 1);
    head.writeUInt8(0, o + 2);
    head.writeUInt8(0, o + 3);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(pngBits(png), o + 6);
    head.writeUInt32LE(png.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((x) => x.png)]);
}

// After every size: when the piece was rendered at 16x16 and 32x32 (and 48x48 if asked) in this run (ctx.written),
// favicon.ico in ctx.dir from those PNGs. Returns { written, notes }: nothing for a raster piece, and a note when
// a size the icon needs was not rendered in this run.
export async function finishPiece(asset, ctx) {
  const none = { written: [], notes: [] };
  if (asset.raster) return none;
  const has = (s) => (asset.sizes ?? []).some((x) => x.width === s && x.height === s);
  if (!has(16) || !has(32)) return none;
  // Only PNGs this run wrote (ctx.written): a file an earlier run left in the folder is never used.
  const thisRun = new Set((ctx.written ?? []).map((f) => path.resolve(f)));
  const images = [];
  for (const s of ICO_SIZES.filter(has)) {
    const png = path.join(ctx.dir, `${s}x${s}.png`);
    if (!thisRun.has(path.resolve(png))) return { written: [], notes: [`favicon.ico was not written: ${s}x${s}.png was not rendered in this run.`] };
    images.push({ size: s, png: await fs.readFile(png) });
  }
  const file = path.join(ctx.dir, "favicon.ico");
  await fs.writeFile(file, writeIco(images));
  return { written: [file], notes: [] };
}
