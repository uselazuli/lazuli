import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { finishPiece, measurePiece, writeIco } from "../src/measure/piece.mjs";
import { ASSET_RUN_CAP_MS, resolveAsset } from "../src/measure/asset.mjs";
import { emptyBrand, parseSizes, readLazuliMd } from "../src/project/lazuli-md.mjs";
import { pieceEvaluators } from "../src/report/evaluators/piece.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// Stub rules (not kit data): the four piece ids, no thresholds.
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/piece.yaml", import.meta.url), "utf8"));
const stub = (id) => stubs.find((r) => r.measure === id);
const judge = (id, report) => pieceEvaluators[id](stub(id), { width: `${report.width}x${report.height}`, piece: report });
const judgeAll = (report) => Object.fromEntries(Object.keys(pieceEvaluators).map((id) => [id, judge(id, report)]));

const src = (dir, name) => fileURLToPath(new URL(`./fixtures/${dir}/${name}`, import.meta.url));

// PNG header: the signature, then the IHDR chunk with width and height as big-endian 32-bit numbers.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ihdr = (buf) => ({ width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });
// Bits per pixel from the IHDR: bit depth (byte 24) times channels of the color type (byte 25; 2 RGB, 6 RGBA).
const bitsOf = (buf) => buf[24] * { 2: 3, 6: 4 }[buf[25]];
// The start of a PNG: signature, IHDR length and type, width, height, bit depth, color type, then a tail.
function fakePng(size, depth, colorType, tail) {
  const head = Buffer.alloc(26);
  PNG_SIGNATURE.copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write("IHDR", 12, "ascii");
  head.writeUInt32BE(size, 16);
  head.writeUInt32BE(size, 20);
  head.writeUInt8(depth, 24);
  head.writeUInt8(colorType, 25);
  return Buffer.concat([head, Buffer.from(tail)]);
}

// The ICO header read back: ICONDIR (reserved, type, count), then one 16-byte entry per image.
function readIco(buf) {
  const count = buf.readUInt16LE(4);
  const entries = [];
  for (let i = 0; i < count; i++) {
    const o = 6 + 16 * i;
    entries.push({
      width: buf.readUInt8(o),
      height: buf.readUInt8(o + 1),
      colors: buf.readUInt8(o + 2),
      reserved: buf.readUInt8(o + 3),
      planes: buf.readUInt16LE(o + 4),
      bits: buf.readUInt16LE(o + 6),
      bytes: buf.readUInt32LE(o + 8),
      offset: buf.readUInt32LE(o + 12),
    });
  }
  return { reserved: buf.readUInt16LE(0), type: buf.readUInt16LE(2), count, entries };
}

let browser;
let cwd;
// The pieces and their assets copied into a folder whose path has spaces, keeping ../assets/ links.
before(async () => {
  cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli piece "));
  await fs.mkdir(path.join(cwd, "pieces"));
  await fs.mkdir(path.join(cwd, "assets"));
  for (const name of await fs.readdir(src("pieces", "."))) await fs.copyFile(src("pieces", name), path.join(cwd, "pieces", name));
  for (const name of ["lazuli-symbol.svg", "lazuli-symbol-simple.svg"]) await fs.copyFile(src("assets", name), path.join(cwd, "assets", name));
  if (noBrowser) return;
  browser = await sharedBrowser();
});
after(async () => {
  await fs.rm(cwd, { recursive: true, force: true });
});

const piece = (name) => path.join(cwd, "pieces", name);
const sizeOf = (text) => parseSizes(text)[0];
// The product cap (ASSET_RUN_CAP_MS, a safety limit) is sized for one check on an idle machine. The full suite
// runs many browsers at once, and a 32 px piece once took past 60 s there while it passes alone in seconds, so
// these runs get four times the cap. A run that truly hangs still stops at that cap and fails, and the cap
// itself is tested below with capMs 1.
const TEST_CAP_MS = 4 * ASSET_RUN_CAP_MS;
const ctxOf = (extra = {}) => ({ browser, cwd, brand: emptyBrand(), dir: path.join(cwd, "out"), capMs: TEST_CAP_MS, ...extra });
const measure = (name, size, extra) => measurePiece(resolveAsset({ target: piece(name), sizes: parseSizes(size), cwd }), ctxOf({ size: sizeOf(size), ...extra }));

// The Brand, read from a LAZULI.md: the two colors of og-good.html, the family the browser renders for its
// text (probed first, so no test depends on installed fonts) and its symbol files.
let brandCache = null;
async function brand() {
  if (brandCache) return brandCache;
  const probe = await measure("og-good.html", "1200x630");
  assert.ok(probe.families.length > 0, "the probe page renders text");
  await fs.writeFile(
    path.join(cwd, "LAZULI.md"),
    [
      "# LAZULI",
      "",
      "## Brand",
      "",
      "- Color: lapis #23399A",
      "- Color: paper #F4EFE6",
      `- Font: ${probe.families[0]}`,
      "- Symbol: assets/lazuli-symbol.svg",
      "- Symbol: assets/lazuli-symbol-simple.svg (up to 32 px)",
      "",
    ].join("\n"),
  );
  brandCache = (await readLazuliMd(cwd)).brand;
  assert.equal(brandCache.colors.length, 2);
  return brandCache;
}

// A browser whose contexts are counted; failEvaluate makes page.evaluate throw.
function counting(real, { failEvaluate = false } = {}) {
  const seen = { opened: 0, closed: 0 };
  const wrapped = {
    newContext: async (options) => {
      const context = await real.newContext(options);
      seen.opened += 1;
      const close = context.close.bind(context);
      context.close = async () => {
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

test("og-good.html at 1200x630 passes all four and writes 1200x630.png", { skip: noBrowser }, async () => {
  const b = await brand();
  const dir = path.join(cwd, "out-good");
  const r = await measure("og-good.html", "1200x630", { brand: b, dir });
  const f = judgeAll(r);
  assert.equal(f["piece.fit"].level, "pass");
  assert.equal(f["piece.fit"].message, "The content fits the 1200x630 canvas.");
  assert.equal(f["piece.palette"].level, "pass");
  assert.equal(f["piece.palette"].message, "Every color read from the piece is a Brand color.");
  assert.equal(f["piece.fonts"].level, "pass");
  assert.equal(f["piece.fonts"].message, "Every font family rendered is a Brand font.");
  assert.equal(f["piece.symbol"].level, "pass");
  assert.equal(f["piece.symbol"].message, "The piece shows the Brand symbol (assets/lazuli-symbol.svg) at 240 px.");
  assert.deepEqual(r.colors.map((c) => c.hex), ["#23399a", "#f4efe6"]);
  assert.ok(r.notes.includes("1 image was not read for color."), r.notes.join("\n"));
  const file = path.join(dir, "1200x630.png");
  assert.deepEqual(r.written, [file]);
  const png = await fs.readFile(file);
  assert.deepEqual(png.subarray(0, 8), PNG_SIGNATURE);
  assert.deepEqual(ihdr(png), { width: 1200, height: 630 });
});

test("og-off.html gives the fit hint 40 px below, the off color from a background and a gradient, and the symbol hint", { skip: noBrowser }, async () => {
  const b = await brand();
  const r = await measure("og-off.html", "1200x630", { brand: b, dir: path.join(cwd, "out-off") });
  const f = judgeAll(r);
  assert.equal(f["piece.fit"].level, "hint");
  assert.ok(f["piece.fit"].message.startsWith("The content runs past the 1200x630 canvas and is cut from the image: 40 px below."), f["piece.fit"].message);
  assert.equal(f["piece.palette"].level, "hint");
  assert.ok(f["piece.palette"].message.startsWith("1 color is not a Brand color."), f["piece.palette"].message);
  assert.deepEqual(f["piece.palette"].evidence, ["#e0457b on div.band, div.badge"]);
  assert.equal(f["piece.symbol"].level, "hint");
  assert.ok(
    f["piece.symbol"].message.startsWith("The piece shows no Brand symbol file (an img, an SVG image or use, or a CSS background that points to it)."),
    f["piece.symbol"].message,
  );
});

test("with no Brand lines every brand check is null and the notes name the line to write", { skip: noBrowser }, async () => {
  const r = await measure("og-good.html", "1200x630", { dir: path.join(cwd, "out-empty") });
  assert.equal(r.offBrand, null);
  assert.equal(r.offBrandFonts, null);
  assert.equal(r.symbol, null);
  const f = judgeAll(r);
  assert.equal(f["piece.palette"], null);
  assert.equal(f["piece.fonts"], null);
  assert.equal(f["piece.symbol"], null);
  assert.equal(f["piece.fit"].level, "pass");
  for (const note of [
    'LAZULI.md has no Brand Color lines, so the palette was not checked; add lines such as "- Color: ink #1a1a1a" under ## Brand.',
    'LAZULI.md has no Brand Font lines, so the fonts were not checked; add lines such as "- Font: Inter" under ## Brand.',
    'LAZULI.md has no Brand Symbol lines, so the symbol was not checked; add lines such as "- Symbol: brand/symbol.svg" under ## Brand.',
  ]) {
    assert.ok(r.notes.includes(note), `${note}\n${r.notes.join("\n")}`);
  }
});

test("favicon.html (no text) gives piece.fonts null with the no-text note, never a pass", { skip: noBrowser }, async () => {
  const b = await brand();
  const r = await measure("favicon.html", "32", { brand: b, dir: path.join(cwd, "out-fav-32") });
  assert.deepEqual(r.families, []);
  assert.equal(judge("piece.fonts", r), null);
  assert.ok(r.notes.includes("The piece renders no text, so its fonts were not checked."), r.notes.join("\n"));
  assert.equal(judge("piece.palette", r).level, "pass");
  assert.equal(judge("piece.symbol", r).message, "The piece shows the Brand symbol (assets/lazuli-symbol-simple.svg) at 24 px.");
});

test("a hidden element with an off color (display none, and inside a height 0 overflow hidden parent) is not read", { skip: noBrowser }, async () => {
  const r = await measure("og-good.html", "1200x630", { dir: path.join(cwd, "out-hidden") });
  const hexes = r.colors.map((c) => c.hex);
  assert.ok(!hexes.includes("#ff0000"), hexes.join(", "));
  assert.ok(!hexes.includes("#00ff00"), hexes.join(", "));
});

test("an inline SVG is read for the fill and stroke of its drawn shapes, not its defs or hidden shapes; its image is a symbol ref", { skip: noBrowser }, async () => {
  const b = await brand();
  const r = await measure("svg.html", "400x300", { brand: b, dir: path.join(cwd, "out-svg") });
  assert.deepEqual(r.colors, [
    { hex: "#23399a", where: ["rect"] },
    { hex: "#f4efe6", where: ["rect"] },
  ]);
  assert.equal(judge("piece.palette", r).level, "pass");
  assert.equal(judge("piece.symbol", r).message, "The piece shows the Brand symbol (assets/lazuli-symbol.svg) at 160 px.");
  assert.ok(r.notes.includes("1 paint value was not read: not a color (such as a url() paint server)."), r.notes.join("\n"));
});

test("body's background is read when body has no box of its own (every child out of flow)", { skip: noBrowser }, async () => {
  const b = await brand();
  const r = await measure("body-bg.html", "400x300", { brand: b, dir: path.join(cwd, "out-body") });
  const f = judge("piece.palette", r);
  assert.equal(f.level, "hint");
  assert.ok(f.message.startsWith("1 color is not a Brand color."), f.message);
  assert.deepEqual(f.evidence, ["#e0457b on body"]);
});

test("a use of an in-document symbol is read with the paint its copy gets", { skip: noBrowser }, async () => {
  const b = await brand();
  const r = await measure("sprite.html", "400x200", { brand: b, dir: path.join(cwd, "out-sprite") });
  assert.deepEqual(r.colors, [
    { hex: "#e0457b", where: ["use.one"] },
    { hex: "#23399a", where: ["use.two"] },
  ]);
  assert.deepEqual(judge("piece.palette", r).evidence, ["#e0457b on use.one"]);
});

test("a gradient stop in oklch is converted and compared, never dropped", { skip: noBrowser }, async () => {
  const b = await brand();
  const r = await measure("oklch.html", "400x300", { brand: b, dir: path.join(cwd, "out-oklch") });
  assert.equal(r.colors.length, 2, JSON.stringify(r.colors));
  assert.equal(r.colors[0].hex, "#23399a");
  assert.match(r.colors[1].hex, /^#[0-9a-f]{6}$/);
  const f = judge("piece.palette", r);
  assert.equal(f.level, "hint");
  assert.ok(f.message.startsWith("1 color is not a Brand color."), f.message);
});

test("an entrance fade is read at its final color", { skip: noBrowser }, async () => {
  const r = await measure("fade.html", "300x200", { dir: path.join(cwd, "out-fade") });
  assert.deepEqual(r.colors.map((c) => c.hex), ["#23399a"]);
});

test("favicon.html at 16, 32, 180 and 512 writes four PNGs and favicon.ico", { skip: noBrowser }, async () => {
  const b = await brand();
  const dir = path.join(cwd, "out-favicon");
  const asset = resolveAsset({ target: piece("favicon.html"), sizes: parseSizes("16,32,180,512"), cwd });
  const written = [];
  for (const size of asset.sizes) {
    const r = await measurePiece(asset, ctxOf({ brand: b, dir, size }));
    written.push(...r.written);
  }
  const more = await finishPiece(asset, ctxOf({ brand: b, dir, size: null, written }));
  assert.deepEqual(written.map((f) => path.basename(f)), ["16x16.png", "32x32.png", "180x180.png", "512x512.png"]);
  assert.deepEqual(ihdr(await fs.readFile(path.join(dir, "16x16.png"))), { width: 16, height: 16 });
  assert.deepEqual(more, { written: [path.join(dir, "favicon.ico")], notes: [] });
  const ico = await fs.readFile(path.join(dir, "favicon.ico"));
  const head = readIco(ico);
  assert.equal(head.reserved, 0);
  assert.equal(head.type, 1);
  assert.equal(head.count, 2);
  assert.deepEqual(head.entries.map((e) => [e.width, e.height]), [[16, 16], [32, 32]]);
  for (const e of head.entries) {
    assert.equal(e.bits, bitsOf(ico.subarray(e.offset)), "the entry declares the bit count of its PNG");
    assert.deepEqual(ico.subarray(e.offset, e.offset + 8), PNG_SIGNATURE);
    assert.deepEqual(ihdr(ico.subarray(e.offset, e.offset + e.bytes)), { width: e.width, height: e.height });
  }
});

test("finishPiece writes nothing without both 16x16 and 32x32", async () => {
  const asset = { target: "x.html", raster: false, sizes: parseSizes("32,180") };
  assert.deepEqual(await finishPiece(asset, { dir: path.join(cwd, "none"), written: [] }), { written: [], notes: [] });
});

test("finishPiece never builds favicon.ico from a PNG this run did not render", async () => {
  const dir = path.join(cwd, "out-stale");
  await fs.mkdir(dir, { recursive: true });
  // A 16x16.png left by an earlier run; this run rendered 32x32 only (16 failed).
  await fs.writeFile(path.join(dir, "16x16.png"), fakePng(16, 8, 2, "old"));
  await fs.writeFile(path.join(dir, "32x32.png"), fakePng(32, 8, 2, "new"));
  const asset = { target: "x.html", raster: false, sizes: parseSizes("16,32") };
  const r = await finishPiece(asset, { dir, written: [path.join(dir, "32x32.png")] });
  assert.deepEqual(r, { written: [], notes: ["favicon.ico was not written: 16x16.png was not rendered in this run."] });
  await assert.rejects(() => fs.access(path.join(dir, "favicon.ico")));
});

test("a piece run past its time cap is stopped, reported and its context closed", { skip: noBrowser }, async () => {
  const { browser: counted, seen } = counting(browser);
  await assert.rejects(
    measure("og-good.html", "1200x630", { browser: counted, dir: path.join(cwd, "out-cap"), capMs: 1 }),
    (err) => err.message === "The piece measure at 1200x630 did not finish within 0.001 s (a safety limit) and was stopped.",
  );
  await assert.rejects(
    measure("app-light-512.png", "512", { browser: counted, dir: path.join(cwd, "out-cap"), capMs: 1 }),
    (err) => err.message === "The piece measure at 512x512 did not finish within 0.001 s (a safety limit) and was stopped.",
  );
  assert.equal(seen.closed, seen.opened);
});

test("writeIco lays out the header, one entry per image and the PNG bytes in order", () => {
  const a = fakePng(16, 8, 2, "first");
  const b = fakePng(256, 8, 6, "second image");
  const ico = writeIco([
    { size: 16, png: a },
    { size: 256, png: b },
  ]);
  const head = readIco(ico);
  assert.deepEqual(head, {
    reserved: 0,
    type: 1,
    count: 2,
    entries: [
      { width: 16, height: 16, colors: 0, reserved: 0, planes: 1, bits: 24, bytes: a.length, offset: 6 + 32 },
      { width: 0, height: 0, colors: 0, reserved: 0, planes: 1, bits: 32, bytes: b.length, offset: 6 + 32 + a.length },
    ],
  });
  assert.equal(ico.length, 6 + 32 + a.length + b.length);
  assert.deepEqual(ico.subarray(38, 38 + a.length), a);
  assert.deepEqual(ico.subarray(38 + a.length), b);
  assert.deepEqual(writeIco([{ size: 16, png: a }, { size: 256, png: b }]), ico);
});

test("a raster piece is read for its size only", { skip: noBrowser }, async () => {
  const b = await brand();
  const raster = "A raster piece is read for its size only; colors, fonts and the symbol are read from its HTML template.";
  const ok = await measure("app-light-512.png", "512", { brand: b, dir: path.join(cwd, "out-raster") });
  assert.equal(ok.raster, true);
  assert.deepEqual(ok.natural, { width: 512, height: 512 });
  assert.equal(judge("piece.fit", ok).level, "pass");
  assert.equal(judge("piece.fit", ok).message, "The image is the declared 512x512.");
  const off = await measure("app-light-512.png", "1200x630", { brand: b, dir: path.join(cwd, "out-raster") });
  assert.equal(judge("piece.fit", off).level, "hint");
  assert.ok(judge("piece.fit", off).message.startsWith("The image is 512x512, not the declared 1200x630."));
  for (const key of ["overflow", "colors", "offBrand", "families", "offBrandFonts", "symbol"]) assert.equal(off[key], null, key);
  for (const id of ["piece.palette", "piece.fonts", "piece.symbol"]) assert.equal(judge(id, off), null, id);
  assert.ok(off.notes.includes(raster), off.notes.join("\n"));
  assert.deepEqual(await finishPiece(resolveAsset({ target: piece("app-light-512.png"), sizes: parseSizes("16,32"), cwd }), ctxOf({ dir: path.join(cwd, "out-raster"), written: [] })), { written: [], notes: [] });
});

test("two runs give the same report", { skip: noBrowser }, async () => {
  const b = await brand();
  const one = await measure("og-off.html", "1200x630", { brand: b, dir: path.join(cwd, "out-twice") });
  const two = await measure("og-off.html", "1200x630", { brand: b, dir: path.join(cwd, "out-twice") });
  assert.deepEqual(one, two);
});

test("the context closes when the reader throws", { skip: noBrowser }, async () => {
  const { browser: counted, seen } = counting(browser, { failEvaluate: true });
  await assert.rejects(measure("og-good.html", "1200x630", { browser: counted, dir: path.join(cwd, "out-throw") }), /stubbed evaluate/);
  assert.ok(seen.opened > 0);
  assert.equal(seen.closed, seen.opened);
});

// H6: overflow hidden on html and body still shows the spill (the reader takes the root's scroll size).
test("a spill under overflow hidden on html and body is still read", { skip: noBrowser }, async () => {
  const r = await measure("hidden-spill.html", "400x300", { dir: path.join(cwd, "out-hidden-spill") });
  assert.deepEqual(r.overflow, { right: 0, bottom: 40 });
  const f = judge("piece.fit", r);
  assert.equal(f.level, "hint");
  assert.ok(f.message.startsWith("The content runs past the 400x300 canvas and is cut from the image: 40 px below."), f.message);
});
