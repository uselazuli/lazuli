import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { measureLayout } from "../src/measure/layout.mjs";
import { layoutEvaluators } from "../src/report/evaluators/layout.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// Stub thresholds (not kit data) chosen to sit between the fixtures' built values.
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/layout.yaml", import.meta.url), "utf8"));
const stub = (id) => stubs.find((r) => r.measure === id);

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function measure(name, width = 1400, ctx = {}) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureLayout(page, ctx);
  } finally {
    await page.context().close();
  }
}

const levels = (r) => Object.fromEntries(
  ["layout.scale-contrast", "layout.empty-space", "layout.focal-point", "layout.grid"].map((id) => [
    id,
    layoutEvaluators[id](stub(id), { width: 1400, layout: r })?.level ?? null,
  ]),
);

let flatSpread;

test("layout-flat: equal text blocks give ratios of 1 and three hints", { skip: noBrowser }, async () => {
  const r = await measure("layout-flat.html");
  assert.equal(r.blocks.length, 4, JSON.stringify(r.blocks));
  assert.ok(r.blocks.every((b) => b.kind === "text"));
  assert.equal(r.textRatio, 1);
  assert.equal(r.areaRatio, 1);
  assert.equal(r.focal.dominance, 1);
  assert.equal(r.emptyCells.length, 9);
  flatSpread = r.emptySpread;
  const l = levels(r);
  assert.equal(l["layout.scale-contrast"], "hint");
  assert.equal(l["layout.empty-space"], "hint");
  assert.equal(l["layout.focal-point"], "hint");
});

test("layout-tension: 200 px headline over 16 px body, the image is focal on the right", { skip: noBrowser }, async () => {
  const r = await measure("layout-tension.html");
  assert.equal(r.bodyPx, 16);
  assert.equal(r.textRatio, 12.5);
  assert.equal(r.focal.selector, "img.photo");
  assert.ok(r.focal.x > 0.5, JSON.stringify(r.focal));
  if (flatSpread === undefined) flatSpread = (await measure("layout-flat.html")).emptySpread;
  assert.ok(r.emptySpread > flatSpread, `${r.emptySpread} > ${flatSpread}`);
  const l = levels(r);
  assert.equal(l["layout.scale-contrast"], "pass");
  assert.equal(l["layout.empty-space"], "pass");
  assert.equal(l["layout.focal-point"], "pass");
});

test("layout-uniform: three centered sections in one container give a grid hint", { skip: noBrowser }, async () => {
  const r = await measure("layout-uniform.html");
  assert.equal(r.sections.length, 3, JSON.stringify(r.sections));
  assert.ok(r.sections.every((s) => s.centered), JSON.stringify(r.sections));
  assert.equal(r.uniformGrid, true);
  const f = layoutEvaluators["layout.grid"](stub("layout.grid"), { width: 1400, layout: r });
  assert.equal(f.level, "hint");
  const { left, right } = r.sections[0];
  assert.equal(
    f.message,
    `Every section sits in the same centered container (${left} px to ${right} px): the grid looks inherited, not chosen. If it was chosen, log it as a decision.`,
  );
});

test("layout-offset: the second section moved off center is not a uniform grid", { skip: noBrowser }, async () => {
  const r = await measure("layout-offset.html");
  assert.equal(r.sections.length, 3);
  assert.equal(r.sections[1].left, 120);
  assert.equal(r.sections[1].centered, false);
  assert.equal(r.uniformGrid, false);
  assert.notEqual(levels(r)["layout.grid"], "hint");
});

test("layout-backdrop: ground is not focal, fixed header has no blocks, numeral bleeds, image crosses", { skip: noBrowser }, async () => {
  const r = await measure("layout-backdrop.html");
  assert.ok(r.focal, "a focal block");
  assert.notEqual(r.focal.selector, "img.bg");
  assert.ok(!r.blocks.some((b) => b.selector === "img.bg"), JSON.stringify(r.blocks));
  assert.ok(!r.blocks.some((b) => ["span", "a"].includes(b.selector)), JSON.stringify(r.blocks));
  assert.ok(r.bleeds.includes("p.numeral"), JSON.stringify(r.bleeds));
  assert.ok(r.crossings.includes("img.cross"), JSON.stringify(r.crossings));
  assert.ok(r.notes.some((n) => n.includes("img.bg")), JSON.stringify(r.notes));
});

test("layout-options: [data-block] pages read title and text sizes, space blocks are not figure", { skip: noBrowser }, async () => {
  const r = await measure("layout-options.html", 1400, { options: true });
  assert.ok(r.blocks.every((b) => b.kind === "block"), JSON.stringify(r.blocks));
  assert.deepEqual(r.blocks.map((b) => b.selector).sort(), ["div#image", "h1#title", "p#text"]);
  assert.equal(r.bodyPx, 16);
  assert.equal(r.textRatio, 6);
  assert.equal(r.blocks.find((b) => b.selector === "div#image").sizePx, null);
  assert.ok(r.notes.some((n) => n.includes("div#space")), JSON.stringify(r.notes));
});

test("app shell: no blocks, one synthetic body section and two notes, no throw", { skip: noBrowser }, async () => {
  const r = await measure("type-app-shell.html", 1000);
  assert.deepEqual(r.blocks, []);
  assert.equal(r.sections.length, 1);
  assert.equal(r.sections[0].selector, "body");
  assert.equal(r.focal, null);
  assert.ok(r.notes.includes("Content sits in a fixed container and was not measured."), JSON.stringify(r.notes));
  assert.ok(r.notes.some((n) => n.startsWith("The page does not scroll")), JSON.stringify(r.notes));
  assert.equal(levels(r)["layout.scale-contrast"], null);
  assert.equal(levels(r)["layout.empty-space"], null);
  assert.equal(levels(r)["layout.grid"], null);
});

test("a link with a background is a control, a plain link is text, hidden text is no block", { skip: noBrowser }, async () => {
  const styled = await measure("weight-styled-link-cta.html");
  assert.equal(styled.blocks.find((b) => b.selector === "a.go").kind, "control");
  assert.equal(styled.blocks.find((b) => b.selector === "a.plain").kind, "text");
  const nav = await measure("weight-transparent-nav-link.html");
  assert.equal(nav.blocks.find((b) => b.selector === "a.nav").kind, "text");
  assert.deepEqual((await measure("type-hidden-clip.html")).blocks.map((b) => b.selector), ["p"]);
  assert.deepEqual((await measure("type-hidden-text.html")).blocks.map((b) => b.selector), ["div.wrap"]);
});

test("layout-clipped: items of a collapsed menu are not blocks, the visible paragraph is", { skip: noBrowser }, async () => {
  const r = await measure("layout-clipped.html", 1000);
  assert.deepEqual(r.blocks.map((b) => b.selector), ["p"], JSON.stringify(r.blocks));
  assert.equal(r.bodyPx, 16);
  assert.equal(r.focal.selector, "p");
});

test("a child set back to visible under a visibility: hidden parent is a block", { skip: noBrowser }, async () => {
  const r = await measure("layout-visibility.html", 1000);
  assert.deepEqual(r.blocks.map((b) => b.selector), ["p.shown"], JSON.stringify(r.blocks));
});

test("the measurer gives the same report twice", { skip: noBrowser }, async () => {
  assert.deepEqual(await measure("layout-backdrop.html"), await measure("layout-backdrop.html"));
});

test("the measurer gives the same report twice on an options page", { skip: noBrowser }, async () => {
  assert.deepEqual(await measure("layout-options.html"), await measure("layout-options.html"));
});

test("evaluator: grid evidence beyond the display limit ends with a count line", () => {
  const s = (i) => ({ selector: `section.s${i}`, top: i * 100, height: 100, left: 20, right: 980, centered: true });
  const f = layoutEvaluators["layout.grid"](rule("layout.grid", { minViewport: 768 }), report({ sections: [0, 1, 2, 3, 4, 5, 6].map(s), uniformGrid: true }));
  assert.equal(f.evidence.length, 6);
  assert.equal(f.evidence[5], "and 2 more");
});

// ---- evaluator unit tests ----
const rule = (id, threshold) => ({ id: "U1", name: "Stub", area: "ui", measure: id, origin: "hypothesis", status: "hypothesis", threshold });
const report = (over) => ({
  width: 1000,
  layout: {
    viewport: { w: 1000, h: 900 }, bodyPx: 16, blocks: [{ selector: "p", kind: "text", x: 0, y: 0, w: 10, h: 10, sizePx: 16 }],
    textRatio: 1, areaRatio: 1, emptyShare: 0.5, emptyCells: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], emptySpread: 0,
    focal: { selector: "p", dominance: 1, x: 0.5, y: 0.5 }, sections: [], uniformGrid: false, bleeds: [], crossings: [], notes: [],
    ...over,
  },
});

test("evaluator: no threshold gives no finding", () => {
  for (const id of ["layout.scale-contrast", "layout.empty-space", "layout.focal-point"]) {
    assert.equal(layoutEvaluators[id](rule(id), report({})), null, id);
  }
});

test("evaluator: one block passes the focal point", () => {
  const m = report({ focal: { selector: "img", dominance: null, x: 0.5, y: 0.5 } });
  assert.equal(layoutEvaluators["layout.focal-point"](rule("layout.focal-point", { minDominance: 2 }), m).level, "pass");
  assert.equal(layoutEvaluators["layout.focal-point"](rule("layout.focal-point", { minDominance: 2 }), report({ focal: null })), null);
});

test("evaluator: scale contrast hints only when both ratios are below, a null ratio counting as below", () => {
  const t = { minTextRatio: 2, minAreaRatio: 2 };
  const f = (over) => layoutEvaluators["layout.scale-contrast"](rule("layout.scale-contrast", t), report(over))?.level ?? null;
  assert.equal(f({ textRatio: 1, areaRatio: 1 }), "hint");
  assert.equal(f({ textRatio: null, areaRatio: 1 }), "hint");
  assert.equal(f({ textRatio: 3, areaRatio: 1 }), "pass");
  assert.equal(f({ textRatio: null, areaRatio: 3 }), "pass");
  assert.equal(f({ blocks: [] }), null);
});

test("evaluator: grid is null with fewer than 2 sections and passes when not uniform", () => {
  const s = (left) => ({ selector: "section", top: 0, height: 100, left, right: 1000 - left, centered: true });
  assert.equal(layoutEvaluators["layout.grid"](rule("layout.grid", { minViewport: 768 }), report({ sections: [s(20)] })), null);
  assert.equal(layoutEvaluators["layout.grid"](rule("layout.grid", { minViewport: 768 }), report({ sections: [s(20), s(40)], uniformGrid: false })).level, "pass");
});

// AP5: sideways scroll at any checked width, read with the kit's own rule.
test("AP5 hints at 390 when the page is 8 px too wide and passes at 1440", { skip: noBrowser }, async () => {
  const { loadKit, KIT_RULES_DIR } = await import("../src/rules/load.mjs");
  const ap5 = (await loadKit({ dirs: [KIT_RULES_DIR] })).rules.find((r) => r.id === "AP5");
  const narrow = await measure("sideways-390.html", 390);
  assert.equal(narrow.sideways, true);
  assert.equal(narrow.scrollWidth, 398);
  const hint = layoutEvaluators["layout.sideways"](ap5, { width: 390, layout: narrow });
  assert.equal(hint.level, "hint");
  assert.equal(hint.message, "At 390 px the page scrolls sideways (content 398 px wide).");
  assert.ok(narrow.notes.includes("The page scrolls sideways; blocks past the edge are not counted as bleeds."), JSON.stringify(narrow.notes));
  const wide = await measure("sideways-390.html", 1440);
  assert.equal(wide.sideways, false);
  const pass = layoutEvaluators["layout.sideways"](ap5, { width: 1440, layout: wide });
  assert.equal(pass.level, "pass");
  assert.equal(pass.message, "At 1440 px the page does not scroll sideways.");
});

test("evaluator: sideways is null without a layout reading and never a fail", () => {
  const src = { id: "AP5", name: "Stub", area: "accessibility", measure: "layout.sideways", origin: "source", status: "active" };
  assert.equal(layoutEvaluators["layout.sideways"](src, { width: 390 }), null);
  assert.equal(layoutEvaluators["layout.sideways"](src, report({ sideways: true, scrollWidth: 1200 })).level, "hint");
  assert.equal(layoutEvaluators["layout.sideways"](src, report({ sideways: false, scrollWidth: 1000 })).level, "pass");
});

test("UG2 says nothing at 390 and still hints at 1440 for one centered container", () => {
  const t = { minViewport: 768 };
  const s = (i) => ({ selector: `section.s${i}`, top: i * 100, height: 100, left: 28, right: 362, centered: true });
  const phone = { ...report({ sections: [s(0), s(1), s(2)], uniformGrid: true }), width: 390 };
  assert.equal(layoutEvaluators["layout.grid"](rule("layout.grid", t), phone), null);
  const w = (i) => ({ selector: `section.s${i}`, top: i * 100, height: 100, left: 120, right: 1320, centered: true });
  const desk = { ...report({ sections: [w(0), w(1), w(2)], uniformGrid: true }), width: 1440 };
  assert.equal(layoutEvaluators["layout.grid"](rule("layout.grid", t), desk).level, "hint");
  // At exactly the cutoff width the grid is judged.
  assert.equal(layoutEvaluators["layout.grid"](rule("layout.grid", t), { ...desk, width: 768 }).level, "hint");
  // Without the cutoff in rule data there is no finding.
  assert.equal(layoutEvaluators["layout.grid"](rule("layout.grid"), desk), null);
});

// ---- the pair of the first view (UC9 read through UR3) ----
test("focal reads the pair lead and the overlap on tension-pair", { skip: noBrowser }, async () => {
  const r = await measure("tension-pair.html");
  assert.equal(r.focal.selector, "img.lead");
  assert.equal(r.focal.second, "img.rival");
  assert.equal(r.focal.dominance, 1.12);
  assert.equal(r.focal.pairLead, 22.4);
  assert.equal(r.focal.pairGapPx, -100);
  const f = layoutEvaluators["layout.focal-point"](rule("layout.focal-point", { minDominance: 2 }), { width: 1400, layout: r });
  assert.equal(f.level, "hint");
  assert.deepEqual(f.moves, {
    UC9: { holds: true, detail: "the two largest blocks, img.lead and img.rival, lead the rest at 22.4x the third (cutoff 2x); they overlap by 100 px" },
  });
});

test("on tension-flat the pair does not lead", { skip: noBrowser }, async () => {
  const r = await measure("tension-flat.html");
  assert.equal(r.focal.selector, "img.one");
  assert.equal(r.focal.second, "img.two");
  assert.equal(r.focal.pairLead, 1.03);
  assert.equal(r.focal.pairGapPx, 80);
  const f = layoutEvaluators["layout.focal-point"](rule("layout.focal-point", { minDominance: 2 }), { width: 1400, layout: r });
  assert.equal(f.level, "hint");
  assert.deepEqual(f.moves, {
    UC9: { holds: false, detail: "the two largest blocks, img.one and img.two, lead the rest at 1.03x the third (cutoff 2x); 80 px apart" },
  });
});

test("evaluator: a focal point that leads carries no moves; a pair with no third block has a null pair lead", () => {
  const t = { minDominance: 2 };
  const pass = layoutEvaluators["layout.focal-point"](rule("layout.focal-point", t), report({ focal: { selector: "img", second: "p", dominance: 3, pairLead: 1, pairGapPx: 10, x: 0.5, y: 0.5 } }));
  assert.equal(pass.level, "pass");
  assert.equal(pass.moves, undefined);
  const two = layoutEvaluators["layout.focal-point"](rule("layout.focal-point", t), report({ focal: { selector: "img", second: "p", dominance: 1, pairLead: null, pairGapPx: 10, x: 0.5, y: 0.5 } }));
  assert.deepEqual(two.moves, { UC9: { holds: false, detail: "the first view has only two blocks, img and p, so no third block shows the pair leading; 10 px apart" } });
});

// ---- which reading a page with data-block marks gets ----

test("a finished-page reading notes the marks it ignores and names the options goal condition", { skip: noBrowser }, async () => {
  const r = await measure("leftover-marks.html", 1000);
  assert.ok(r.notes.includes("This page has data-block marks; check-design measures it as a finished page and ignores them (only a file covered by an options goal is read by its marks)."), JSON.stringify(r.notes));
  assert.ok(!r.notes.some((n) => n.startsWith("Read as an option")), JSON.stringify(r.notes));
});

test("an options reading names the options goals that cover the page", { skip: noBrowser }, async () => {
  const goals = [{ piece: "Hero", target: "./leftover-marks.html" }, { piece: "Sketches", target: "./*.html" }, { piece: "Drafts", target: "./pages/*.html" }];
  const r = await measure("leftover-marks.html", 1000, { options: true, goals });
  assert.ok(r.notes.includes('Read as an option (covered by the options goals "Sketches", "Drafts"): its data-block marks are the blocks, as render-options reads them.'), JSON.stringify(r.notes));
  assert.ok(!r.notes.some((n) => n.startsWith("This page has data-block marks")), JSON.stringify(r.notes));
});

test("an options reading names a single options goal in the singular", { skip: noBrowser }, async () => {
  const r = await measure("leftover-marks.html", 1000, { options: true, goals: [{ piece: "Sketches", target: "./*.html" }] });
  assert.ok(r.notes.includes('Read as an option (covered by the options goal "Sketches"): its data-block marks are the blocks, as render-options reads them.'), JSON.stringify(r.notes));
});

// ---- the viewport overflow lock, read in one place ----

test("composition read viewport reports lockedX on a body with overflow-x clip and on html with overflow hidden, false on a visible page", { skip: noBrowser }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-viewport-"));
  const composition = await fs.readFile(new URL("../src/measure/in-page/composition.js", import.meta.url), "utf8");
  const pages = [
    ["body-clip.html", "<body style=\"overflow-x:clip\"><p>One</p></body>", { lockedX: true, lockedY: false }],
    ["html-hidden.html", "<html style=\"overflow:hidden\"><body><p>One</p></body></html>", { lockedX: true, lockedY: true }],
    ["visible.html", "<body><p>One</p></body>", { lockedX: false, lockedY: false }],
  ];
  try {
    for (const [name, html, expected] of pages) {
      const file = path.join(dir, name);
      await fs.writeFile(file, `<!doctype html><meta charset="utf-8"><title>Viewport</title>${html}`);
      const page = await openTarget(browser, file, 1000);
      try {
        const got = await page.evaluate(`(${composition})(${JSON.stringify({ read: "viewport" })})`);
        assert.equal(got.lockedX, expected.lockedX, `${name} ${JSON.stringify(got)}`);
        assert.equal(got.lockedY, expected.lockedY, `${name} ${JSON.stringify(got)}`);
      } finally {
        await page.context().close();
      }
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("a sticky box wrapped alone in a column beside the pictures is read: its heading and button are blocks", { skip: noBrowser }, async () => {
  const r = await measure("weight-sticky-column.html", 1000);
  // The box's aside shares its rows with the pictures, found by climbing through the aside that holds only the box.
  const selectors = r.blocks.map((b) => b.selector);
  assert.ok(selectors.includes("h1") && selectors.includes("button.add"), JSON.stringify(selectors));
});
