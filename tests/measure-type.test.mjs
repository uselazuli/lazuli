import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { measureType, nameMatches, groupFamilies, countedFamilies } from "../src/measure/type.mjs";
import { typeEvaluators } from "../src/report/evaluators/type.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function measure(name, width = 1400) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureType(page);
  } finally {
    await page.context().close();
  }
}

const rule = (id, threshold) => ({ id: "T1", name: "Stub", area: "typography", measure: id, origin: "hypothesis", status: "hypothesis", threshold });
const report = (over) => ({
  width: 1000,
  type: { families: [], fallbacks: [], blocks: [], body: null, scale: { sizesPx: [], ratios: [] }, headings: [], notes: [], ...over },
});
const block = (over) => ({ selector: "p", chars: 400, lines: 4, charsPerLine: 100, sizePx: 16, lineHeightRatio: 1.5, ...over });

test("type-good: monospace column of 60ch gives 50 to 60 chars per line", { skip: noBrowser }, async () => {
  const r = await measure("type-good.html");
  assert.ok(r.body, "body is not null");
  assert.ok(r.body.lines >= 3, `lines ${r.body.lines}`);
  assert.ok(r.body.charsPerLine >= 50 && r.body.charsPerLine <= 60, `charsPerLine ${r.body.charsPerLine}`);
  assert.deepEqual(r.fallbacks, []);
  assert.deepEqual(r.headings.map((h) => h.level), [1, 2]);
  assert.ok(r.headings[0].sizePx > r.headings[1].sizePx);
  assert.ok(r.families.length >= 1);
});

test("type-defects: long lines, many families, inverted headings, one-word last line", { skip: noBrowser }, async () => {
  const r = await measure("type-defects.html");
  assert.ok(r.body.charsPerLine > 100, `charsPerLine ${r.body.charsPerLine}`);
  assert.ok(r.families.length >= 3, `families ${JSON.stringify(r.families)}`);
  const m = { width: 1400, type: r };
  assert.equal(typeEvaluators["type.hierarchy"](rule("type.hierarchy"), m).level, "hint");
  assert.equal(typeEvaluators["type.heading-rag"](rule("type.heading-rag"), m).level, "hint");
});

test("type-fallback: a webfont that 404s is reported as a fallback, without hanging", { skip: noBrowser }, async () => {
  const started = Date.now();
  const r = await measure("type-fallback.html");
  assert.ok(Date.now() - started < 10_000, "finished under 10 s");
  assert.ok(r.fallbacks.length >= 1);
  assert.equal(r.fallbacks[0].declared, "Missing Sans");
  assert.ok(!r.fallbacks[0].rendered.includes("Missing Sans"));
  assert.ok(r.fallbacks[0].rendered.length >= 1);
});

test("evaluator: line length outside the threshold is a hint", () => {
  // The bounds sit around the stub block's own 60 characters per line; the 130 one is outside.
  const inside = 60;
  const t = { minChars: inside - 10, maxChars: inside + 10, minLines: 2 };
  const m = report({ blocks: [block({ charsPerLine: 130 }), block({ charsPerLine: inside })] });
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), m);
  assert.equal(f.level, "hint");
  assert.equal(f.width, 1000);
  assert.equal(f.evidence.length, 1);
  const ok = report({ blocks: [block({ charsPerLine: inside })] });
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), ok).level, "pass");
});

test("evaluator: no threshold gives no finding", () => {
  const m = report({ blocks: [block({ charsPerLine: 300 })], scale: { sizesPx: [40, 16], ratios: [1.01] } });
  for (const id of ["type.families", "type.line-length", "type.body-size", "type.line-height", "type.scale"]) {
    assert.equal(typeEvaluators[id](rule(id), m), null, id);
  }
});

test("evaluator: scale step below minStepRatio is a hint", () => {
  // The cutoff sits between the two stub steps (20 to 19 and 19 to 16).
  const t = { minStepRatio: (20 / 19 + 19 / 16) / 2 };
  const low = report({ scale: { sizesPx: [20, 19, 16], ratios: [20 / 19, 19 / 16] } });
  assert.equal(typeEvaluators["type.scale"](rule("type.scale", t), low).level, "hint");
  const ok = report({ scale: { sizesPx: [32, 24, 16], ratios: [32 / 24, 24 / 16] } });
  assert.equal(typeEvaluators["type.scale"](rule("type.scale", t), ok).level, "pass");
});

test("evaluator: a measurer result of null is skipped by evaluate, and empty reports do not throw", () => {
  const m = report({});
  assert.equal(typeEvaluators["type.fallback"](rule("type.fallback"), m).level, "pass");
  assert.equal(typeEvaluators["type.hierarchy"](rule("type.hierarchy"), m).level, "pass");
  assert.equal(typeEvaluators["type.heading-rag"](rule("type.heading-rag"), m).level, "pass");
  assert.equal(typeEvaluators["type.body-size"](rule("type.body-size", { minPx: 1, maxPx: 2 }), m), null);
});

test("a declared webfont that loaded is not a fallback even when Chrome reports another name", { skip: noBrowser }, async (t) => {
  const file = fileURLToPath(new URL("./fixtures/pages/type-local-face.html", import.meta.url));
  const page = await openTarget(browser, file, 1000);
  try {
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some((f) => f.family.includes("Brand Sans") && f.status === "loaded");
    });
    if (!loaded) return t.skip("no local font available for the face on this machine");
    const r = await measureType(page);
    assert.deepEqual(r.fallbacks, []);
  } finally {
    await page.context().close();
  }
});

test("script, style, noscript and display:none text is not counted as copy", { skip: noBrowser }, async () => {
  const r = await measure("type-hidden-text.html", 1000);
  assert.ok(r.body, "the visible wrapper is the body block");
  assert.ok(r.body.chars < 100, `chars ${r.body.chars}`);
  assert.ok(r.body.lines >= 2, `lines ${r.body.lines}`);
  for (const b of r.blocks) assert.ok(b.lines >= 1);
});

test("visually hidden (sr-only) boxes are not copy or blocks", { skip: noBrowser }, async () => {
  const r = await measure("type-hidden-text.html", 1000);
  assert.ok(!r.blocks.some((b) => b.selector === "p.sr"), JSON.stringify(r.blocks));
  assert.equal(r.blocks.length, 1);
  assert.ok(r.body.chars < 100 && r.body.lines >= 2, JSON.stringify(r.body));
});

test("clip-only and clip-path-only text is not copy", { skip: noBrowser }, async () => {
  const r = await measure("type-hidden-clip.html", 1000);
  assert.deepEqual(r.blocks.map((b) => b.chars), [19], JSON.stringify(r.blocks));
});

test("text clipped away by an ancestor (collapsed menu, scrolled-out slide) or placed off the page is not read", { skip: noBrowser }, async () => {
  const r = await measure("type-collapsed.html", 1000);
  assert.equal(r.families.length, 1, JSON.stringify(r.families));
  // Only "Visible copy in the page face." (30) and "The slide in view." (18) are read.
  assert.deepEqual(r.blocks.map((b) => b.chars), [30, 18], JSON.stringify(r.blocks));
  assert.deepEqual(r.headings.map((h) => h.level), [1]);
});

test("text below the first screen of a page-size scroll box counts; a small scroll box still clips", { skip: noBrowser }, async () => {
  const r = await measure("type-scroll-shell.html", 1000);
  // The paragraphs' face and the monospace heading at the end; the cursive ticker item scrolled out is not read.
  assert.equal(r.families.length, 2, JSON.stringify(r.families));
  assert.equal(r.blocks.length, 10, JSON.stringify(r.blocks));
  assert.ok(r.blocks.every((b) => b.selector === "p"), JSON.stringify(r.blocks));
});

test("a scroll main that fills the viewport under a header is the page scroller: its last heading counts", { skip: noBrowser }, async () => {
  const r = await measure("type-shell-header.html", 1000);
  // The paragraphs' face and the monospace heading after 40 paragraphs, reached by scrolling main.
  assert.equal(r.families.length, 2, JSON.stringify(r.families));
  // The h2 (24 px) is read for the scale too.
  assert.deepEqual(r.scale.sizesPx, [24, 16]);
});

test("an absolute box under a static clipping ancestor is not cut by it; its containing block's clip still applies", { skip: noBrowser }, async () => {
  const r = await measure("type-escape-clip.html", 1000);
  // Read: the page face and the monospace dropdown of the static nav. Not read: the cursive dropdown cut by its
  // positioned menu, and the fantasy box pinned inside a transformed clip (that clip is its containing block).
  assert.equal(r.families.length, 2, JSON.stringify(r.families));
  assert.deepEqual(r.blocks.map((b) => `${b.selector}:${b.chars}`).sort(), ["div.drop:37", "p:38"], JSON.stringify(r.blocks));
});

test("line count: an inline citation tile set lower in its line is on that line, and tight lines stay apart", { skip: noBrowser }, async () => {
  const r = await measure("type-inline-chip.html", 1000);
  const lines = Object.fromEntries(r.blocks.map((b) => [b.selector, b.lines]));
  assert.equal(lines["p.chip"], 3, JSON.stringify(r.blocks));
  assert.equal(lines["p.tight"], 3, JSON.stringify(r.blocks));
});

test("an app shell (body overflow hidden, out-of-flow root) is still measured", { skip: noBrowser }, async () => {
  const r = await measure("type-app-shell.html", 1000);
  assert.ok(r.blocks.length > 0, JSON.stringify(r.blocks));
  assert.equal(r.body.selector, "p");
  assert.ok(r.body.lines >= 2);
  assert.deepEqual(r.headings.map((h) => h.level), [1]);
});

test("nameMatches: same name, style words and punctuation match; other families do not", () => {
  assert.equal(nameMatches("Raleway", ["Raleway Thin"]), true);
  assert.equal(nameMatches("geistMono", ["Geist Mono"]), true);
  assert.equal(nameMatches("satoshi", ["Satoshi Medium"]), true);
  assert.equal(nameMatches("Inter", ["Inter SemiBold Italic"]), true);
  assert.equal(nameMatches("Roboto Flex", ["Roboto Flex Variable"]), true);
  assert.equal(nameMatches("Raleway", ["Arial"]), false);
  assert.equal(nameMatches("Noto Sans", ["Noto Sans Mono"]), false);
  assert.equal(nameMatches("Segoe UI", ["Segoe UI Emoji"]), false);
  assert.equal(nameMatches("", ["Arial"]), false);
  assert.equal(nameMatches("Noto Sans", ["Arial", "Noto Sans Bold"]), true);
});

test("countedFamilies: a family counts when an element asks for it first or it paints most of an element's glyphs", () => {
  const font = (familyName, glyphCount) => ({ familyName, glyphCount });
  const perElement = [
    [font("Inter", 40), font("Segoe UI Symbol", 1)], // a symbol in a sentence: a per-glyph fallback
    [font("Satoshi Medium", 20), font("Arial", 2)],
    [font("Consolas", 10)], // asked for as a generic (monospace): it paints all of it
    null,
  ];
  const { glyphs, ignored } = countedFamilies(perElement, ["Inter", "Satoshi"]);
  assert.deepEqual([...glyphs.keys()].sort(), ["Consolas", "Inter", "Satoshi Medium"]);
  assert.deepEqual(ignored, [{ family: "Arial", glyphs: 2 }, { family: "Segoe UI Symbol", glyphs: 1 }]);
  // A fallback that paints a whole element (a webfont that failed) is counted.
  const failed = countedFamilies([[font("Times New Roman", 30)]], ["Missing Sans"]);
  assert.deepEqual([...failed.glyphs.keys()], ["Times New Roman"]);
});

test("evaluator: short lines are not hinted when a line as wide as the viewport could not hold the minimum", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  // 10 px per character: a 390 px viewport holds 39 characters at most, a 1440 px one 144.
  const narrow = { ...report({ blocks: [block({ charsPerLine: 30, charAdvancePx: 10 })] }), width: 390 };
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), narrow), null);
  const wide = { ...report({ blocks: [block({ charsPerLine: 30, charAdvancePx: 10 })] }), width: 1440 };
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), wide).level, "hint");
  const long = { ...report({ blocks: [block({ charsPerLine: 120, charAdvancePx: 3 })] }), width: 390 };
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), long).level, "hint");
});

test("groupFamilies: style names merge into their family, distinct families stay apart", () => {
  const pick = (g) => g.map((x) => [x.family, x.glyphs]);
  assert.deepEqual(pick(groupFamilies(new Map([["Poppins", 10], ["Poppins Medium", 5]]), ["Poppins"])), [["Poppins", 15]]);
  assert.deepEqual(pick(groupFamilies(new Map([["Raleway Thin", 4]]), ["Raleway"])), [["Raleway Thin", 4]]);
  assert.deepEqual(
    pick(groupFamilies(new Map([["Noto Sans", 10], ["Noto Sans Mono", 3]]), ["Noto Sans", "Noto Sans Mono"])),
    [["Noto Sans", 10], ["Noto Sans Mono", 3]],
  );
  assert.deepEqual(
    pick(groupFamilies(new Map([["Segoe UI", 7], ["Segoe UI Emoji", 2]]), ["Segoe UI"])),
    [["Segoe UI", 7], ["Segoe UI Emoji", 2]],
  );
  assert.deepEqual(pick(groupFamilies(new Map([["Inter", 9], ["Inter Bold", 1]]), [])), [["Inter", 10]]);
});

test("a font request that never finishes ends at the cap with a note", { skip: noBrowser }, async () => {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  try {
    const page = await context.newPage();
    await page.route("**/slow-sans.woff2", () => {}); // never fulfilled, never aborted
    const file = fileURLToPath(new URL("./fixtures/pages/type-slow-font.html", import.meta.url));
    await page.goto(pathToFileURL(file).href, { waitUntil: "domcontentloaded" });
    const started = Date.now();
    const r = await measureType(page);
    assert.ok(Date.now() - started < 10_000, "finished under 10 s");
    assert.ok(r.notes.includes("Fonts were still loading after 3 s; measured what was rendered."), JSON.stringify(r.notes));
    assert.ok(r.families.length >= 1);
    assert.ok(r.fallbacks.some((f) => f.declared === "Slow Sans"), JSON.stringify(r.fallbacks));
  } finally {
    await context.close();
  }
});

test("TR1 skips a five-line caption of 84 characters", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  const caption = block({ selector: "p.caption", chars: 84, lines: 5, charsPerLine: 16.8, charAdvancePx: 8 });
  const m = { ...report({ blocks: [caption] }), width: 1440 };
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), m), null);
  // Next to a paragraph that passes, the caption is not listed and the pass says what was skipped.
  const body = block({ chars: 600, lines: 10, charsPerLine: 60, charAdvancePx: 8 });
  const both = { ...report({ blocks: [caption, body] }), width: 1440 };
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), both);
  assert.equal(f.level, "pass");
  assert.equal(f.message, "Line length is between 45 and 90 characters in every block of 3 lines or more; blocks under 135 characters in all were read as captions and not judged.");
});

test("TR1 still hints a long narrow paragraph", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  const narrow = block({ selector: "p.narrow", chars: 600, lines: 20, charsPerLine: 30, charAdvancePx: 8 });
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), { ...report({ blocks: [narrow] }), width: 1440 });
  assert.equal(f.level, "hint");
  assert.deepEqual(f.evidence, ["p.narrow: 30 characters per line over 20 lines"]);
});

const lineHeightRule = rule("type.line-height", { minRatio: 1.2, maxRatio: 1.5 });
const lineHeight = (blocks) => typeEvaluators["type.line-height"](lineHeightRule, report({ blocks }));

test("TR2 passes a 64 px heading at 0.95", () => {
  const f = lineHeight([block({ lines: 2, sizePx: 64, lineHeightRatio: 0.95, large: true })]);
  assert.equal(f.level, "pass", JSON.stringify(f));
  assert.ok(f.message.endsWith("; 1 display block (large scale) was checked for the upper bound only."), f.message);
});

test("TR2 still hints a 16 px paragraph at 1.1", () => {
  const f = lineHeight([block({ lines: 4, sizePx: 16, lineHeightRatio: 1.1, large: false })]);
  assert.equal(f.level, "hint", JSON.stringify(f));
  assert.ok(f.evidence.some((e) => e === "p: 1.1 at 16 px"), f.evidence.join("\n"));
});

test("TR2 still hints a 64 px heading at 1.8", () => {
  const f = lineHeight([block({ lines: 2, sizePx: 64, lineHeightRatio: 1.8, large: true })]);
  assert.equal(f.level, "hint", JSON.stringify(f));
});

test("TR1 does not read a NaN count as a caption", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), report({ blocks: [block({ chars: NaN, charsPerLine: 100, lines: 4 })] }));
  assert.equal(f.level, "hint", JSON.stringify(f));
});

test("display-tight: the measurer marks large scale blocks", { skip: noBrowser }, async () => {
  const { blocks } = await measure("display-tight.html");
  const by = (cls) => blocks.find((b) => b.selector === `p.${cls}`);
  assert.equal(by("display").large, true);
  assert.equal(by("bold").large, true);
  assert.equal(by("copy").large, false);
  const f = lineHeight(blocks.filter((b) => b.lines >= 2));
  assert.equal(f.level, "hint", JSON.stringify(f));
  assert.ok(f.evidence.every((e) => e.startsWith("p.copy")), f.evidence.join("\n"));
});

test("heading lines: a smaller run on the baseline is on its line, tight lines stay apart (the block line rule)", { skip: noBrowser }, async () => {
  const r = await measure("type-heading-mixed.html", 1000);
  const [h1, h2] = r.headings;
  assert.deepEqual({ lines: h1.lines, last: h1.lastLineWords }, { lines: 1, last: 6 }, JSON.stringify(r.headings));
  assert.deepEqual({ lines: h2.lines, last: h2.lastLineWords }, { lines: 2, last: 2 }, JSON.stringify(r.headings));
});

test("TR1 reads the floor against the page's reading column, not the viewport", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  // 8 px per character: a 342 px column holds 42.75 characters at most, a 600 px one 75.
  const at = (column, width) => ({ ...report({ blocks: [block({ selector: "p.short", chars: 600, lines: 20, charsPerLine: 30, charAdvancePx: 8, columnPx: column })] }), width });
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), at(342, 390)), null);
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), at(600, 1440));
  assert.equal(f.level, "hint");
  assert.deepEqual(f.evidence, ["p.short: 30 characters per line over 20 lines"]);
  // The column is the widest any running-text block is given: a narrow aside beside a wide main is judged against the main's.
  const aside = block({ selector: "p.aside", chars: 600, lines: 20, charsPerLine: 30, charAdvancePx: 8, columnPx: 260 });
  const main = block({ selector: "p.main", chars: 900, lines: 15, charsPerLine: 60, charAdvancePx: 8, columnPx: 1312 });
  const g = typeEvaluators["type.line-length"](rule("type.line-length", t), { ...report({ blocks: [main, aside] }), width: 1440 });
  assert.deepEqual(g.evidence, ["p.aside: 30 characters per line over 20 lines"]);
});

test("TR1's reading column is never wider than the viewport", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  // 9.5 px per character: the 390 px viewport holds 41 characters; a column read as 1380 px (text in a track that runs
  // past the viewport) must not make the floor stricter than the viewport would.
  const track = block({ selector: "p.card", chars: 600, lines: 20, charsPerLine: 30, charAdvancePx: 9.5, columnPx: 1380 });
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), { ...report({ blocks: [track] }), width: 390 }), null);
});

test("type-column: the reading column inside the page's gutters excuses short lines at 390, an aside beside a main is hinted at 1440", { skip: noBrowser }, async () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  const phone = await measure("type-column.html", 390);
  const p = phone.blocks.find((b) => b.selector === "p.aside");
  assert.ok(p && p.charsPerLine < 45, JSON.stringify(phone.blocks));
  // 390 less the page's 64 px padding on each side.
  assert.ok(Math.abs(p.columnPx - 262) <= 1, JSON.stringify(p));
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), { width: 390, type: phone }), null);
  // Ten words of four letters in a 20ch monospace box: lines of four, four and two words. Every line but the last
  // holds 20 characters (19 set and the space folded at the wrap); the last line, 9, is left out of the full-line average.
  const mono = phone.blocks.find((b) => b.selector === "p.mono");
  assert.deepEqual([mono.lines, mono.chars, mono.charsPerLine, mono.charsPerFullLine], [3, 49, 16.3, 20]);
  const desk = await measure("type-column.html", 1440);
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), { width: 1440, type: desk });
  assert.equal(f.level, "hint");
  assert.deepEqual(f.evidence.map((e) => e.split(":")[0]), ["p.aside"]);
});

test("type-letter: a narrow letter column alone on a page is hinted at 1440, its wrapper's own width is not a gutter", { skip: noBrowser }, async () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  const desk = await measure("type-letter.html", 1440);
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), { width: 1440, type: desk });
  assert.equal(f?.level, "hint", JSON.stringify(desk.blocks));
  assert.ok(f.evidence.every((e) => e.startsWith("p.letter:")), JSON.stringify(f.evidence));
});

test("type-letter: a display: contents parent's padding is not a gutter, and lines that end at a <br> are left out of the full-line average", { skip: noBrowser }, async () => {
  const phone = await measure("type-letter.html", 390);
  // The address sits in a display: contents box that declares 100 px of padding a side, which draws nothing:
  // its column is the viewport less the page's 16 px padding a side.
  const address = phone.blocks.find((b) => b.selector === "p.address");
  assert.ok(address && Math.abs(address.columnPx - 358) <= 1, JSON.stringify(phone.blocks));
  // 20ch monospace: "walk past reed bank" wraps after 19 characters, then three forced breaks end three short lines and the
  // last line ends the block. Only the one soft-wrapped line is full: 20 characters (19 set and the folded space).
  assert.deepEqual([address.lines, address.fullLines, address.charsPerFullLine], [5, 1, 20]);
  // A verse of forced breaks only has no full line.
  const verse = phone.blocks.find((b) => b.selector === "p.verse");
  assert.deepEqual([verse.lines, verse.fullLines], [4, 0]);
});

test("TR1 averages the full lines of a block: the last line ends the paragraph and does not measure the column", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  // 4 lines, 160 characters: 40 per line counting the short last line, 46 over the three full lines.
  const ragged = block({ selector: "p.ragged", chars: 160, lines: 4, charsPerLine: 40, charsPerFullLine: 46, fullLines: 3, charAdvancePx: 7, columnPx: 350 });
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), { ...report({ blocks: [ragged] }), width: 390 });
  assert.equal(f.level, "pass");
  const short = block({ selector: "p.short", chars: 160, lines: 5, charsPerLine: 32, charsPerFullLine: 36, fullLines: 4, charAdvancePx: 7, columnPx: 350 });
  const g = typeEvaluators["type.line-length"](rule("type.line-length", t), { ...report({ blocks: [short] }), width: 390 });
  assert.deepEqual(g.evidence, ["p.short: 36 characters per full line over 5 lines"]);
});

test("TR1 reads the long bound through the full-line average", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  // 88 per line counting the short last line, 92 over the full lines: over the 90 bound.
  const wide = block({ selector: "p.wide", chars: 440, lines: 5, charsPerLine: 88, charsPerFullLine: 92, fullLines: 4, charAdvancePx: 8, columnPx: 1312 });
  const f = typeEvaluators["type.line-length"](rule("type.line-length", t), { ...report({ blocks: [wide] }), width: 1440 });
  assert.equal(f.level, "hint");
  assert.deepEqual(f.evidence, ["p.wide: 92 characters per full line over 5 lines"]);
});

test("TR1 does not judge a block with no full line: every line ends at a forced break or ends the block", () => {
  const t = { minChars: 45, maxChars: 90, minLines: 3 };
  const verse = block({ selector: "p.verse", chars: 160, lines: 6, charsPerLine: 26.7, charsPerFullLine: null, fullLines: 0, charAdvancePx: 8, columnPx: 1312 });
  assert.equal(typeEvaluators["type.line-length"](rule("type.line-length", t), { ...report({ blocks: [verse] }), width: 1440 }), null);
});
