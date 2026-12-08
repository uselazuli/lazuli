import fs from "node:fs/promises";
import path from "node:path";
import { ASSET_RUN_CAP_MS, AssetInputError, loadAssetBytes, resolveAsset, withinCap } from "./asset.mjs";
import { sameTarget } from "../project/match.mjs";

// Definitions fixed before any asset was measured, never edited after a reading (not cutoffs).
// The ladder: 16 is the spec's smallest size; a size is the longer side of the symbol's box.
export const SYMBOL_SIZES = [512, 256, 128, 64, 48, 32, 24, 16];
// The two extremes a symbol is read on.
export const BACKGROUNDS = [
  { name: "light", hex: "#ffffff" },
  { name: "dark", hex: "#000000" },
];
// Sampling limits, noted when they cut, and the sheet's display zoom (not rule cutoffs).
export const MAX_PARTS = 24;
export const MAX_STROKES = 50;
export const ZOOM = 8;
// Safety limit, not a rule cutoff: an SVG whose use references add more elements than this once drawn is not
// drawn at all (ten levels of ten nested uses in 2 KB draw 10^10 elements and hold the renderer until it crashes).
export const MAX_USE_COPIES = 10000;
// Layout of the render page (display only): space between tiles.
const GAP = 8;

let symbolScript;
let strokesScript;
let usesScript;
let contrastScript;

const TYPE_OF_EXT = { ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
const plural = (n, one, many) => (n === 1 ? one : many);

function labelOf(target) {
  const text = String(target).trim();
  try {
    const u = new URL(text);
    if (u.protocol === "http:" || u.protocol === "https:") return decodeURIComponent(u.pathname.split("/").pop() || u.hostname);
  } catch {
    // a path, not a URL
  }
  return path.basename(text);
}

// The bytes of one file as a data URL, and its SVG text when it is an SVG.
async function loadFile(asset, browser) {
  const { bytes, type } = await loadAssetBytes(asset, browser);
  const mime = String(type ?? "").split(";")[0].trim().toLowerCase() || TYPE_OF_EXT[asset.ext] || "";
  const svg = mime === "image/svg+xml" || asset.ext === ".svg";
  return { url: `data:${svg ? "image/svg+xml" : mime};base64,${bytes.toString("base64")}`, svgText: svg ? bytes.toString("utf8") : null };
}

// The Brand symbol that serves a size below the main one: the smallest "up to <n> px" that covers it.
function servingSymbol(smaller, size) {
  return smaller.filter((s) => size <= s.upTo).sort((a, b) => a.upTo - b.upTo)[0] ?? null;
}

const tilesHtml = (tiles) =>
  `<!doctype html><html><head><style>html,body{margin:0;background:transparent}` +
  `.t{position:absolute;top:0;display:flex;align-items:center;justify-content:center}` +
  `.t img{width:100%;height:100%;object-fit:contain;display:block}</style></head><body>` +
  tiles.map((t) => `<div class="t" style="left:${t.x}px;width:${t.size}px;height:${t.size}px"><img alt="" src="${t.url}"></div>`).join("") +
  `</body></html>`;

// The label under a tile: its size only. The sheet is what the blind look (GR5) sees, so it carries no file
// name, host or brand.
export const sheetLabel = (size) => `${size} px`;

// The contact sheet: per background, the tiles at their real size labeled with their size, and under them
// the sizes up to 48 enlarged ZOOM times, pixelated.
export const sheetHtml = (shots) =>
  `<!doctype html><html><head><style>html,body{margin:0;background:#808080;font:12px/1.3 sans-serif}` +
  `.bg{width:max-content;min-width:100%}.row{display:flex;align-items:flex-end;gap:16px;padding:16px}` +
  `.cell{display:flex;flex-direction:column;gap:4px;white-space:nowrap}` +
  `.zoom img{image-rendering:pixelated}</style></head><body>` +
  BACKGROUNDS.map(
    (bg) =>
      `<div class="bg" style="background:${bg.hex};color:${bg.name === "dark" ? "#ffffff" : "#000000"}">` +
      `<div class="row">${shots.map((t) => `<div class="cell"><img alt="" width="${t.size}" height="${t.size}" src="${t.shot}"><span>${sheetLabel(t.size)}</span></div>`).join("")}</div>` +
      `<div class="row zoom">${shots
        .filter((t) => t.size <= 48)
        .map((t) => `<div class="cell"><img alt="" width="${t.size * ZOOM}" height="${t.size * ZOOM}" src="${t.shot}"><span>${t.size} px x${ZOOM}</span></div>`)
        .join("")}</div></div>`,
  ).join("") +
  `</body></html>`;

// Reads a symbol from its large size down to 16 px: silhouette kept, color parts drawn, edge contrast on light
// and dark, SVG stroke widths, and a contact sheet in ctx.dir. One context, device scale 1, every request
// aborted; the symbol is drawn through <img> (no script runs) and an SVG is read for strokes as a sanitized copy.
export async function measureSymbol(asset, ctx) {
  const { browser, cwd = process.cwd(), brand, dir } = ctx;
  symbolScript ??= await fs.readFile(new URL("./in-page/symbol.js", import.meta.url), "utf8");
  strokesScript ??= await fs.readFile(new URL("./in-page/svg-strokes.js", import.meta.url), "utf8");
  usesScript ??= await fs.readFile(new URL("./in-page/svg-uses.js", import.meta.url), "utf8");
  contrastScript ??= await fs.readFile(new URL("./in-page/contrast.js", import.meta.url), "utf8");
  const notes = [];

  // Which Brand symbol this asset is: the main one (no range) may hand its small sizes to a symbol declared
  // "up to <n> px"; a symbol with a range is read only up to n.
  const symbols = brand?.symbols ?? [];
  const mine = symbols.find((s) => sameTarget(s.file, asset.target, cwd)) ?? null;
  let ladder = SYMBOL_SIZES;
  let smaller = [];
  if (mine?.upTo != null) {
    ladder = SYMBOL_SIZES.filter((s) => s <= mine.upTo);
    if (ladder.length === 0) throw new AssetInputError(`The Brand says ${mine.file} serves up to ${mine.upTo} px; the symbol ladder starts at 16 px.`);
  } else if (mine) {
    smaller = symbols.filter((s) => s.upTo != null);
  }

  const main = { label: labelOf(asset.target), ...(await loadFile(asset, browser)) };
  const others = [];
  for (const s of smaller) {
    const other = resolveAsset({ target: s.file, cwd });
    others.push({ label: labelOf(s.file), upTo: s.upTo, ...(await loadFile(other, browser)) });
  }

  const width = SYMBOL_SIZES.reduce((sum, s) => sum + s + GAP, GAP);
  const context = await browser.newContext({ viewport: { width, height: SYMBOL_SIZES[0] + 2 * GAP }, deviceScaleFactor: 1 });
  return withinCap(context, ctx.capMs ?? ASSET_RUN_CAP_MS, "The symbol measure", async () => {
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    await page.setContent("<!doctype html><html><body></body></html>");
    // Each SVG is parsed (not drawn) first: markup that is not SVG, or use references that would draw past
    // MAX_USE_COPIES, stop the measure before any drawing.
    for (const f of [main, ...others].filter((x) => x.svgText !== null)) {
      const u = await page.evaluate(`(${usesScript})(${JSON.stringify(f.svgText)}, ${MAX_USE_COPIES})`);
      if (!u.parsed) throw new Error(`${f.label} could not be read as SVG markup; it was not drawn or measured.`);
      if (u.copies > MAX_USE_COPIES) {
        throw new Error(`${f.label} draws more than ${MAX_USE_COPIES} elements through use references (a safety limit); it was not drawn or measured.`);
      }
    }
    const natural = await page.evaluate(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { w: img.naturalWidth, h: img.naturalHeight };
    }, main.url);
    if (!(natural.w > 0 && natural.h > 0)) throw new Error(`The symbol ${main.label} has no size once decoded.`);
    const long = Math.max(natural.w, natural.h);
    if (!main.svgText) {
      if (long < 16) throw new AssetInputError(`The asset is ${natural.w}x${natural.h} px; the symbol ladder needs at least 16 px.`);
      const fits = ladder.filter((s) => s <= long);
      if (fits.length < ladder.length) notes.push(`The file is ${natural.w}x${natural.h} px; sizes above ${fits[0]} px were not rendered.`);
      ladder = fits;
    }
    const box = (s) => ({ w: Math.round((s * natural.w) / long), h: Math.round((s * natural.h) / long) });
    if (natural.w !== natural.h) {
      const b = box(16);
      notes.push(`Sizes are the longer side of the symbol's box: at 16 px this symbol is ${b.w}x${b.h} px.`);
    }

    // Each size is drawn by the main file or by the Brand symbol that serves it.
    const plan = ladder.map((size) => {
      const other = servingSymbol(others, size);
      return { size, file: other ?? main };
    });
    const ref = Math.max(...plan.filter((p) => p.file === main).map((p) => p.size), -Infinity);
    if (!Number.isFinite(ref)) throw new AssetInputError(`Every size of ${main.label} is served by a smaller Brand symbol; nothing of it is read.`);
    const files = [main, ...others]
      .map((f) => ({ file: f.label, sizes: plan.filter((p) => p.file === f).map((p) => p.size) }))
      .filter((f) => f.sizes.length > 0);

    let x = GAP;
    const tiles = plan.map((p) => {
      const t = { size: p.size, file: p.file.label, url: p.file.url, x };
      x += p.size + GAP;
      return t;
    });
    await page.setContent(tilesHtml(tiles));
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    const shots = [];
    for (const t of tiles) {
      const buf = await page.screenshot({ type: "png", omitBackground: true, clip: { x: t.x, y: 0, width: t.size, height: t.size } });
      shots.push({ size: t.size, file: t.file, shot: `data:image/png;base64,${buf.toString("base64")}` });
    }
    const fileRefs = Object.fromEntries(files.map((f) => [f.file, Math.max(...f.sizes)]));
    const input = {
      tiles: shots.map((s) => ({ size: s.size, file: s.file, url: s.shot })),
      ref,
      main: main.label,
      fileRefs,
      backgrounds: BACKGROUNDS,
      maxParts: MAX_PARTS,
    };
    const read = await page.evaluate(`(${symbolScript})(${JSON.stringify(input)}, ${contrastScript})`);
    // The note names the rule that reads the silhouette when the run has one (ctx.rules).
    const silhouetteId = ctx.rules?.find((r) => r.measure === "symbol.silhouette")?.id;
    const silhouetteName = silhouetteId ? `the silhouette (${silhouetteId})` : "the silhouette";
    if (read.opaque) notes.push(`The asset has no transparent pixel at ${ref} px, so its silhouette is its box; ${silhouetteName} was not measured.`);
    else if (read.empty) notes.push(`The asset draws no pixel at ${ref} px; ${silhouetteName} was not measured.`);
    for (const f of files) {
      const n = read.colors[f.file];
      if (n > MAX_PARTS) notes.push(`${f.file} has ${n} colors at ${fileRefs[f.file]} px (4 bits per channel); the ${MAX_PARTS} largest were read as parts.`);
    }

    // Strokes from each SVG file, at that file's own largest size.
    let strokes = null;
    const thinnest = [];
    const svgFiles = [main, ...others].filter((f) => f.svgText !== null && fileRefs[f.label] !== undefined);
    if (svgFiles.length === 0) {
      notes.push("Strokes are read from an SVG only.");
    } else {
      strokes = [];
      let found = 0;
      let parsed = 0;
      let liveText = 0;
      let external = 0;
      const byFile = new Map();
      const strokePage = await context.newPage();
      await strokePage.setContent("<!doctype html><html><head><style>html,body{margin:0}</style></head><body></body></html>");
      for (const f of svgFiles) {
        const fref = fileRefs[f.label];
        // Selectors are built for the strokes the report lists (the first MAX_STROKES) and the thinnest only.
        const listed = Math.max(0, MAX_STROKES - strokes.length);
        const r = await strokePage.evaluate(`(${strokesScript})(${JSON.stringify(f.svgText)}, ${fref}, ${listed})`);
        if (!r.parsed) notes.push(`${f.label} could not be read as SVG markup; its strokes were not read.`);
        else parsed += 1;
        liveText += r.liveText;
        external += r.external;
        found += r.strokes.length;
        const kept = r.strokes.slice(0, Math.max(0, MAX_STROKES - strokes.length)).map((s) => ({ file: f.label, ...s }));
        strokes.push(...kept);
        // Every stroke is judged; MAX_STROKES caps only the list in the report.
        byFile.set(f.label, { ref: fref, strokes: r.strokes });
      }
      if (found > MAX_STROKES) notes.push(`The symbol has ${found} stroked shapes; the first ${MAX_STROKES} are listed, every one is checked.`);
      // Shapes drawn only through use references are not read for strokes.
      if (found === 0 && parsed > 0) notes.push("No stroke was found outside use references; thin filled shapes are read by the parts check only.");
      for (const p of plan) {
        const own = byFile.get(p.file.label);
        if (!own || own.strokes.length === 0) continue;
        const at = own.strokes
          .map((s) => ({ selector: s.selector, px: s.fixed ? s.refPx : (s.refPx * p.size) / own.ref }))
          .sort((a, b) => a.px - b.px)[0];
        thinnest.push({ size: p.size, px: +at.px.toFixed(3), selector: at.selector });
      }
      if (liveText > 0) {
        notes.push(
          `The symbol has ${liveText} live text ${plural(liveText, "element; it renders", "elements; they render")} in this machine's fonts. Outline the text for a stable mark.`,
        );
      }
      if (external > 0) {
        notes.push(`The symbol points to ${external} ${plural(external, "file outside itself; it was", "files outside itself; they were")} not loaded.`);
      }
    }

    const sheet = await context.newPage();
    await sheet.setContent(sheetHtml(shots));
    await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    await fs.mkdir(dir, { recursive: true });
    const sheetFile = path.join(dir, "symbol-sheet.png");
    await sheet.screenshot({ type: "png", fullPage: true, path: sheetFile });

    const b = box(ref);
    return {
      ref,
      sizes: ladder,
      files,
      aspect: { width: b.w, height: b.h },
      silhouette: read.silhouette,
      parts: read.parts,
      contrast: read.contrast,
      strokes,
      thinnest,
      written: [sheetFile],
      notes,
    };
  });
}
