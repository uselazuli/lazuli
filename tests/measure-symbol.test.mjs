import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { MAX_STROKES, MAX_USE_COPIES, measureSymbol } from "../src/measure/symbol.mjs";
import { resolveAsset } from "../src/measure/asset.mjs";
import { emptyBrand } from "../src/project/lazuli-md.mjs";
import { symbolEvaluators } from "../src/report/evaluators/symbol.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// Stub rules (not kit data): the four cutoffs fixed before any asset was measured.
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/symbol.yaml", import.meta.url), "utf8"));
const stub = (id) => stubs.find((r) => r.measure === id);
const judge = (id, report) => symbolEvaluators[id](stub(id), { width: "512 to 16", symbol: report });

const fixture = (name) => fileURLToPath(new URL(`./fixtures/assets/${name}`, import.meta.url));

// The WCAG ratio as this test computes it (the same formula as tests/measure-color.test.mjs).
const channel = (v) => {
  v /= 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

let browser;
let cwd;
before(async () => {
  cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli symbol "));
  if (noBrowser) return;
  browser = await sharedBrowser();
});
after(async () => {
  await fs.rm(cwd, { recursive: true, force: true });
});

const ctxOf = (extra = {}) => ({ browser, cwd, brand: emptyBrand(), dir: path.join(cwd, "out"), ...extra });
const measure = (name, extra) => measureSymbol(resolveAsset({ target: fixture(name), cwd }), ctxOf(extra));

// A browser whose contexts are counted: every request, every open and close, and a flag a script of the
// symbol would set on a page (read just before the context closes). failEvaluate makes page.evaluate throw.
function counting(real, { failEvaluate = false } = {}) {
  const seen = { opened: 0, closed: 0, requests: 0, flags: [] };
  const wrapped = {
    newContext: async (options) => {
      const context = await real.newContext(options);
      seen.opened += 1;
      context.on("request", () => (seen.requests += 1));
      const close = context.close.bind(context);
      context.close = async () => {
        for (const p of context.pages()) seen.flags.push(await p.evaluate(() => window.__lazuliHostile ?? null).catch(() => "unread"));
        seen.closed += 1;
        return close();
      };
      if (failEvaluate) {
        const newPage = context.newPage.bind(context);
        context.newPage = async () => {
          const p = await newPage();
          p.evaluate = async () => {
            throw new Error("stubbed evaluate");
          };
          return p;
        };
      }
      return context;
    },
  };
  return { browser: wrapped, seen };
}

test("square.svg: overlap 1 at every size, one part kept everywhere, edge contrast from its fill", { skip: noBrowser }, async () => {
  const r = await measure("square.svg");
  assert.equal(r.ref, 512);
  assert.deepEqual(r.sizes, [512, 256, 128, 64, 48, 32, 24, 16]);
  assert.deepEqual(r.files, [{ file: "square.svg", sizes: [512, 256, 128, 64, 48, 32, 24, 16] }]);
  assert.deepEqual(r.aspect, { width: 512, height: 512 });
  assert.deepEqual(r.silhouette, r.sizes.map((size) => ({ size, overlap: 1 })));
  assert.deepEqual(r.parts, [{ file: "square.svg", hex: "#23399a", share: 1, keptAt: r.sizes, lostAt: [] }]);
  const light = +ratio("#23399a", "#ffffff").toFixed(2);
  const dark = +ratio("#23399a", "#000000").toFixed(2);
  for (const size of r.sizes) {
    assert.equal(r.contrast.find((c) => c.size === size && c.background === "light").median, light, String(size));
    assert.equal(r.contrast.find((c) => c.size === size && c.background === "dark").median, dark, String(size));
  }
  assert.equal(judge("symbol.silhouette", r).message, "The silhouette keeps at least 80% of its large shape down to 16 px.");
  assert.equal(judge("symbol.detail", r).message, "Every part of the symbol of at least 2% of it is still drawn at 16 px.");
  assert.equal(judge("symbol.stroke", r), null);
  assert.ok(r.notes.includes("No stroke was found outside use references; thin filled shapes are read by the parts check only."), JSON.stringify(r.notes));
  assert.deepEqual(r.strokes, []);
});

test("stripes.svg: bars far under half a pixel at 16 px lose the silhouette", { skip: noBrowser }, async () => {
  const r = await measure("stripes.svg");
  const f = judge("symbol.silhouette", r);
  assert.equal(f.level, "hint");
  assert.ok(f.message.startsWith("The silhouette keeps less than 80% of its large shape at "), f.message);
  assert.ok(f.message.endsWith(", 16 px."), f.message);
  assert.deepEqual(r.silhouette.find((x) => x.size === 16), { size: 16, overlap: 0 });
});

test("wordmark-wide.svg: a size is the longer side of the box", { skip: noBrowser }, async () => {
  const r = await measure("wordmark-wide.svg");
  assert.ok(r.notes.includes("Sizes are the longer side of the symbol's box: at 16 px this symbol is 16x4 px."), JSON.stringify(r.notes));
  assert.deepEqual(r.aspect, { width: 512, height: 128 });
});

// 16 px is chosen because the three lines of 6 units are 0.56 px of 16 px together; the
// readings at the sizes between are antialiasing and are not asserted.
test("gold-lines.svg: the gold part is kept at 512 and lost at 16", { skip: noBrowser }, async () => {
  const r = await measure("gold-lines.svg");
  const gold = r.parts.find((p) => p.hex === "#d0a030");
  assert.ok(gold, JSON.stringify(r.parts));
  assert.ok(gold.keptAt.includes(512), JSON.stringify(gold));
  assert.ok(gold.lostAt.includes(16), JSON.stringify(gold));
  const f = judge("symbol.detail", r);
  assert.equal(f.level, "hint");
  assert.ok(f.evidence.some((e) => e.startsWith("#d0a030 (3.5% of the symbol) is gone at ")), JSON.stringify(f.evidence));
});

test("ring.svg: the stroke width follows the ladder and goes under 1 px at 32, 24, 16", { skip: noBrowser }, async () => {
  const r = await measure("ring.svg");
  assert.deepEqual(r.strokes, [{ file: "ring.svg", selector: "svg > circle:nth-of-type(1)", refPx: 12, fixed: false }]);
  const px = (size) => r.thinnest.find((t) => t.size === size).px;
  assert.equal(px(512), 12);
  assert.equal(px(64), 1.5);
  assert.equal(px(48), 1.125);
  assert.equal(px(32), 0.75);
  const f = judge("symbol.stroke", r);
  assert.equal(f.message, "Strokes go under 1 px at 32, 24, 16 px.");
  assert.ok(f.evidence.includes("32 px: svg > circle:nth-of-type(1) is 0.75 px"), JSON.stringify(f.evidence));
});

test("dark-square.svg: a contrast hint on the dark background only", { skip: noBrowser }, async () => {
  const r = await measure("dark-square.svg");
  const f = judge("symbol.contrast", r);
  assert.equal(f.level, "hint");
  assert.equal(f.message, "Half of the symbol's edge is under 3:1 on dark (#000000) at 8 sizes.");
  assert.ok(f.evidence.length > 0);
  // Evidence shows five lines and "and <n> more"; the report holds every reading.
  for (const e of f.evidence.filter((x) => !x.startsWith("and "))) assert.ok(e.startsWith("On dark (#000000) at "), e);
  for (const c of r.contrast.filter((x) => x.background === "dark")) assert.ok(c.median < 3, JSON.stringify(c));
  const light = +ratio("#111111", "#ffffff").toFixed(2);
  for (const c of r.contrast.filter((x) => x.background === "light")) assert.equal(c.median, light);
});

// The headline names each background under the cutoff with its own count of sizes (pure, no browser).
test("the contrast hint names the background in its message", () => {
  const read = (bg, hex, size, median) => ({ background: bg, hex, size, median, edgePixels: 4 });
  const report = (contrast) => ({ contrast, sizes: [32, 16], ref: 32 });
  const light = judge("symbol.contrast", report([read("light", "#ffffff", 32, 2), read("dark", "#000000", 32, 9), read("light", "#ffffff", 16, 2.5), read("dark", "#000000", 16, 9)]));
  assert.equal(light.message, "Half of the symbol's edge is under 3:1 on light (#ffffff) at 2 sizes.");
  const both = judge("symbol.contrast", report([read("light", "#ffffff", 32, 2), read("dark", "#000000", 32, 9), read("light", "#ffffff", 16, 4), read("dark", "#000000", 16, 1.5)]));
  assert.equal(both.message, "Half of the symbol's edge is under 3:1 on light (#ffffff) at 1 size and on dark (#000000) at 1 size.");
});

test("the not-measured silhouette note names the rule that reads it", { skip: noBrowser }, async () => {
  const r = await measure("lazuli-app-light-512.png", { rules: [{ id: "GR1", measure: "symbol.silhouette" }] });
  assert.ok(r.notes.includes("The asset has no transparent pixel at 512 px, so its silhouette is its box; the silhouette (GR1) was not measured."), JSON.stringify(r.notes));
});

test("lazuli-app-light-512.png: an opaque box has no silhouette, its edge contrast is still read", { skip: noBrowser }, async () => {
  const r = await measure("lazuli-app-light-512.png");
  assert.equal(r.silhouette, null);
  assert.ok(r.notes.includes("The asset has no transparent pixel at 512 px, so its silhouette is its box; the silhouette was not measured."), JSON.stringify(r.notes));
  assert.equal(judge("symbol.silhouette", r), null);
  assert.equal(r.contrast.length, 16);
  assert.ok(r.contrast.every((c) => c.edgePixels > 0 && c.median !== null), JSON.stringify(r.contrast));
  assert.equal(r.strokes, null);
});

test("lazuli-favicon-32.png: the ladder starts at the file's own size", { skip: noBrowser }, async () => {
  const r = await measure("lazuli-favicon-32.png");
  assert.deepEqual(r.sizes, [32, 24, 16]);
  assert.equal(r.ref, 32);
  assert.ok(r.notes.includes("The file is 32x32 px; sizes above 32 px were not rendered."), JSON.stringify(r.notes));
  assert.equal(r.strokes, null);
  assert.ok(r.notes.includes("Strokes are read from an SVG only."), JSON.stringify(r.notes));
  assert.equal(judge("symbol.stroke", r), null);
});

test("lazuli-favicon.ico is read as a symbol", { skip: noBrowser }, async () => {
  const asset = resolveAsset({ target: fixture("lazuli-favicon.ico"), cwd });
  assert.equal(asset.kind, "symbol");
  const r = await measureSymbol(asset, ctxOf());
  assert.equal(r.strokes, null);
  assert.ok(r.sizes.length > 0);
  assert.ok(Array.isArray(r.contrast) && r.contrast.length === r.sizes.length * 2);
});

test("a raster under 16 px is refused with ASSET_INPUT", { skip: noBrowser }, async () => {
  const file = path.join(cwd, "tiny 12.png");
  const context = await browser.newContext({ viewport: { width: 100, height: 100 }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    await page.setContent('<div style="position:absolute;left:0;top:0;width:12px;height:12px;background:#23399a"></div>');
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 12, height: 12 } });
  } finally {
    await context.close();
  }
  await assert.rejects(
    () => measureSymbol(resolveAsset({ target: file, cwd }), ctxOf()),
    (err) => err.code === "ASSET_INPUT" && err.message === "The asset is 12x12 px; the symbol ladder needs at least 16 px.",
  );
});

test("a Brand main symbol hands the sizes up to 32 to its simple version", { skip: noBrowser }, async () => {
  const brand = {
    ...emptyBrand(),
    symbols: [
      { file: fixture("lazuli-symbol.svg"), upTo: null },
      { file: fixture("lazuli-symbol-simple.svg"), upTo: 32 },
    ],
  };
  const r = await measure("lazuli-symbol.svg", { brand });
  assert.deepEqual(r.files, [
    { file: "lazuli-symbol.svg", sizes: [512, 256, 128, 64, 48] },
    { file: "lazuli-symbol-simple.svg", sizes: [32, 24, 16] },
  ]);
  assert.equal(r.ref, 512);
  assert.deepEqual([...new Set(r.parts.map((p) => p.file))], ["lazuli-symbol.svg", "lazuli-symbol-simple.svg"]);
  // The simple file measured on its own is read only up to its range.
  const simple = await measure("lazuli-symbol-simple.svg", { brand });
  assert.deepEqual(simple.sizes, [32, 24, 16]);
  assert.equal(simple.ref, 32);
});

test("hostile.svg: nothing runs or fetches, external references and live text are noted", { skip: noBrowser }, async () => {
  const { browser: counted, seen } = counting(browser);
  const r = await measureSymbol(resolveAsset({ target: fixture("hostile.svg"), cwd }), ctxOf({ browser: counted }));
  assert.equal(seen.requests, 0);
  assert.equal(seen.opened, seen.closed);
  assert.ok(seen.flags.length > 0);
  assert.ok(seen.flags.every((f) => f === null), JSON.stringify(seen.flags));
  assert.ok(r.notes.includes("The symbol points to 4 files outside itself; they were not loaded."), JSON.stringify(r.notes));
  assert.ok(r.notes.includes("The symbol has 1 live text element; it renders in this machine's fonts. Outline the text for a stable mark."), JSON.stringify(r.notes));
});

test("the kit symbol keeps its own #fragment references and has no external note", { skip: noBrowser }, async () => {
  const r = await measure("lazuli-symbol.svg");
  assert.ok(!r.notes.some((n) => n.startsWith("The symbol points to")), JSON.stringify(r.notes));
  assert.ok(!r.notes.some((n) => n.startsWith("The symbol has ") && n.includes("live text")), JSON.stringify(r.notes));
});

test("an image embedded as a data: URL is inside the file, not an external reference", { skip: noBrowser }, async () => {
  const inner = (await fs.readFile(fixture("square.svg"))).toString("base64");
  const file = path.join(cwd, "embedded.svg");
  await fs.writeFile(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image href="data:image/svg+xml;base64,${inner}" width="512" height="512"/></svg>`);
  const r = await measureSymbol(resolveAsset({ target: file, cwd }), ctxOf());
  assert.ok(!r.notes.some((n) => n.startsWith("The symbol points to")), JSON.stringify(r.notes));
  assert.equal(r.silhouette.find((x) => x.size === 512).overlap, 1);
});

test("every stroke is checked: the 51st, the only thin one, makes the stroke check hint", { skip: noBrowser }, async () => {
  // 50 strokes 32 units wide (1 px at 16 px) and a 51st 16 units wide (0.5 px at 16 px).
  const wide = Array.from({ length: 50 }, (_, i) => `<line x1="0" y1="${i * 8 + 40}" x2="512" y2="${i * 8 + 40}" stroke="#23399a" stroke-width="32"/>`).join("");
  const file = path.join(cwd, "many strokes.svg");
  await fs.writeFile(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${wide}<line id="thin" x1="0" y1="500" x2="512" y2="500" stroke="#23399a" stroke-width="16"/></svg>`);
  const r = await measureSymbol(resolveAsset({ target: file, cwd }), ctxOf());
  assert.equal(r.strokes.length, 50);
  assert.ok(r.notes.includes("The symbol has 51 stroked shapes; the first 50 are listed, every one is checked."), JSON.stringify(r.notes));
  assert.deepEqual(r.thinnest.find((t) => t.size === 16), { size: 16, px: 0.5, selector: "svg > line#thin" });
  const f = judge("symbol.stroke", r);
  assert.equal(f.level, "hint");
  assert.equal(f.message, "Strokes go under 1 px at 24, 16 px.");
});

test("two runs give the same report", { skip: noBrowser }, async () => {
  const one = await measure("lazuli-symbol.svg");
  const two = await measure("lazuli-symbol.svg");
  assert.deepEqual(one, two);
});

test("the context closes when the analysis throws", { skip: noBrowser }, async () => {
  const { browser: counted, seen } = counting(browser, { failEvaluate: true });
  await assert.rejects(() => measureSymbol(resolveAsset({ target: fixture("square.svg"), cwd }), ctxOf({ browser: counted })), /stubbed evaluate/);
  assert.ok(seen.opened >= 1);
  assert.equal(seen.opened, seen.closed);
});

test("the sheet is written", { skip: noBrowser }, async () => {
  const dir = path.join(cwd, "sheet dir");
  const r = await measure("square.svg", { dir });
  assert.deepEqual(r.written, [path.join(dir, "symbol-sheet.png")]);
  const bytes = await fs.readFile(r.written[0]);
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

// Levels of ten <use> each pointing at the level below: 10^levels copies of one stroked path once drawn.
const useBomb = (levels) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><path id="l0" d="M1 1h2v2z" fill="none" stroke="#000" stroke-width="1"/>` +
  Array.from({ length: levels }, (_, i) => `<g id="l${i + 1}">${`<use href="#l${i}"/>`.repeat(10)}</g>`).join("") +
  `</defs><use href="#l${levels}"/></svg>`;

test("a nested use bomb is counted before anything is drawn and stops the measure fast", { skip: noBrowser }, async () => {
  const file = path.join(cwd, "use bomb.svg");
  await fs.writeFile(file, useBomb(8));
  const { browser: counted, seen } = counting(browser);
  const started = Date.now();
  await assert.rejects(
    () => measureSymbol(resolveAsset({ target: file, cwd }), ctxOf({ browser: counted })),
    (err) => err.message === `use bomb.svg draws more than ${MAX_USE_COPIES} elements through use references (a safety limit); it was not drawn or measured.`,
  );
  assert.ok(Date.now() - started < 15000, `took ${Date.now() - started} ms`);
  assert.equal(seen.opened, seen.closed);
});

test("use copies under the safety limit are drawn and measured", { skip: noBrowser }, async () => {
  const file = path.join(cwd, "use small.svg");
  await fs.writeFile(file, useBomb(2));
  const r = await measureSymbol(resolveAsset({ target: file, cwd }), ctxOf());
  assert.ok(r.notes.includes("No stroke was found outside use references; thin filled shapes are read by the parts check only."), JSON.stringify(r.notes));
});

test("20,000 strokes are all checked and the run stays bounded", { skip: noBrowser }, async () => {
  // 19,999 strokes 32 units wide and one 16 units wide at the end; the selector is built only for listed and thinnest strokes.
  const wide = `<line x1="0" y1="40" x2="512" y2="40" stroke="#23399a" stroke-width="32"/>`.repeat(19999);
  const file = path.join(cwd, "twenty thousand.svg");
  await fs.writeFile(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${wide}<line id="thin" x1="0" y1="500" x2="512" y2="500" stroke="#23399a" stroke-width="16"/></svg>`);
  const started = Date.now();
  const r = await measureSymbol(resolveAsset({ target: file, cwd }), ctxOf());
  assert.ok(Date.now() - started < 45000, `took ${Date.now() - started} ms`);
  assert.equal(r.strokes.length, MAX_STROKES);
  assert.equal(r.strokes[1].selector, "svg > line:nth-of-type(2)");
  assert.ok(r.notes.includes(`The symbol has 20000 stroked shapes; the first ${MAX_STROKES} are listed, every one is checked.`), JSON.stringify(r.notes));
  assert.deepEqual(r.thinnest.find((t) => t.size === 16), { size: 16, px: 0.5, selector: "svg > line#thin" });
});

test("ties for the thinnest stroke go to the first in the file, fixed or not", { skip: noBrowser }, async () => {
  const file = path.join(cwd, "ties.svg");
  const line = (y, extra) => `<line x1="0" y1="${y}" x2="512" y2="${y}" stroke="#000" stroke-width="16"${extra}/>`;
  await fs.writeFile(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${line(40, "")}${line(80, ' id="second"')}${line(120, ' vector-effect="non-scaling-stroke"')}</svg>`);
  const r = await measureSymbol(resolveAsset({ target: file, cwd }), ctxOf());
  assert.deepEqual(r.thinnest.find((t) => t.size === 512), { size: 512, px: 16, selector: "svg > line:nth-of-type(1)" });
  assert.deepEqual(r.thinnest.find((t) => t.size === 16), { size: 16, px: 0.5, selector: "svg > line:nth-of-type(1)" });
});

test("a run past its time cap is stopped, reported and its context closed", { skip: noBrowser }, async () => {
  const { browser: counted, seen } = counting(browser);
  await assert.rejects(
    () => measureSymbol(resolveAsset({ target: fixture("square.svg"), cwd }), ctxOf({ browser: counted, capMs: 1 })),
    (err) => err.message === "The symbol measure did not finish within 0.001 s (a safety limit) and was stopped.",
  );
  assert.equal(seen.opened, seen.closed);
});

test("an SVG that is not SVG markup gets one clear note", { skip: noBrowser }, async () => {
  const file = path.join(cwd, "broken.svg");
  await fs.writeFile(file, `<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>`);
  await assert.rejects(
    () => measureSymbol(resolveAsset({ target: file, cwd }), ctxOf()),
    (err) => err.message === "broken.svg could not be read as SVG markup; it was not drawn or measured.",
  );
});
