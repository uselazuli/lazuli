import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { openTarget } from "../src/browser.mjs";
import { measureA11y } from "../src/measure/a11y.mjs";
import { a11yEvaluators } from "../src/report/evaluators/a11y.mjs";
import { MEASURERS, needsThreshold, measurersFor } from "../src/measure/registry.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

const stubRule = (measure, threshold, over = {}) => ({
  id: "A1",
  name: "Stub",
  area: "accessibility",
  measure,
  origin: "norm",
  status: "active",
  threshold,
  ...over,
});
// Fixture-driven values; the kit's real ones come from the rule data.
const RULES = [
  stubRule("a11y.target-size", { minPx: 24 }),
  stubRule("a11y.generic-links", { phrases: ["click here", "saiba mais"] }, { origin: "hypothesis", status: "hypothesis" }),
];

async function measure(name, rules = RULES, width = 1000) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureA11y(page, { rules, width });
  } finally {
    await page.context().close();
  }
}

test("a11y-defects: every planted defect is listed", { skip: noBrowser }, async () => {
  const r = await measure("a11y-defects.html");
  assert.equal(r.lang, "");
  assert.equal(r.title.trim(), "");
  assert.ok(r.images.some((i) => i.selector.includes("noalt")), `images ${JSON.stringify(r.images)}`);
  assert.ok(r.images[0].src.startsWith("data:image/gif"));
  const roles = r.unnamed.map((u) => `${u.role}:${u.selector}`);
  assert.ok(roles.some((x) => x.startsWith("button:") && x.includes("iconbtn")), roles.join(" | "));
  assert.ok(roles.some((x) => x.startsWith("textbox:") && x.includes("nolabel")), roles.join(" | "));
  assert.ok(r.genericLinks.some((l) => /^click\s+here/i.test(l.text)), JSON.stringify(r.genericLinks));
  assert.deepEqual(r.headings.map((h) => h.level), [1, 3]);
  const small = r.targets.filter((t) => t.w === 16 && t.h === 16);
  assert.equal(small.length, 2, JSON.stringify(r.targets));
  assert.ok(small.some((t) => t.selector.includes("close")) && small.some((t) => t.selector.includes("open")));
});

test("a11y-good: names from aria-label, title, aria-labelledby and hidden text; nothing is reported", { skip: noBrowser }, async () => {
  const r = await measure("a11y-good.html");
  assert.equal(r.lang, "pt-BR");
  assert.equal(r.title, "A11y good");
  assert.deepEqual(r.unnamed, []);
  assert.deepEqual(r.images, []);
  assert.deepEqual(r.genericLinks, []);
  assert.deepEqual(r.targets, []);
  assert.deepEqual(r.headings.map((h) => h.level), [1, 2]);
});

test("a11y-defects: without rule thresholds the threshold-driven lists stay empty", { skip: noBrowser }, async () => {
  const r = await measure("a11y-defects.html", []);
  assert.deepEqual(r.targets, []);
  assert.deepEqual(r.genericLinks, []);
  assert.ok(r.unnamed.length >= 2);
});

test("registry: a11y ids and thresholds", () => {
  const m = MEASURERS.find((x) => x.name === "a11y");
  assert.ok(m);
  for (const id of ["a11y.names", "a11y.alt", "a11y.lang", "a11y.title", "a11y.headings", "a11y.generic-links", "a11y.target-size", "a11y.focus-visible", "a11y.focus-obscured", "a11y.reflow", "a11y.text-spacing", "a11y.decorative-images"]) {
    assert.ok(m.ids.includes(id), id);
  }
  assert.equal(needsThreshold("a11y.target-size"), true);
  assert.equal(needsThreshold("a11y.generic-links"), true);
  assert.equal(needsThreshold("a11y.names"), false);
  assert.equal(needsThreshold("a11y.reflow"), true);
  assert.equal(needsThreshold("a11y.text-spacing"), true);
  assert.equal(needsThreshold("a11y.focus-visible"), false);
  assert.equal(needsThreshold("a11y.focus-obscured"), false);
  assert.equal(needsThreshold("a11y.decorative-images"), true);
  assert.equal(measurersFor([{ measure: "a11y.lang" }]).map((x) => x.name).join(), "a11y");
});

const m = (over) => ({ width: 1000, a11y: { title: "T", lang: "en", unnamed: [], images: [], headings: [{ level: 1, text: "A" }], genericLinks: [], targets: [], notes: [], ...over } });

test("evaluators: unnamed entries fail a norm rule, pass when none", () => {
  const rule = stubRule("a11y.names");
  const bad = a11yEvaluators["a11y.names"](rule, m({ unnamed: [{ role: "button", selector: "button.x" }] }));
  assert.equal(bad.level, "fail");
  assert.ok(bad.evidence[0].includes("button.x"));
  assert.equal(a11yEvaluators["a11y.names"](rule, m()).level, "pass");
  assert.equal(a11yEvaluators["a11y.names"](rule, { width: 1000 }), null);
});

test("evaluators: alt, lang, title, target-size", () => {
  assert.equal(a11yEvaluators["a11y.alt"](stubRule("a11y.alt"), m({ images: [{ selector: "img", src: "a.png" }] })).level, "fail");
  assert.equal(a11yEvaluators["a11y.lang"](stubRule("a11y.lang"), m({ lang: "" })).level, "fail");
  assert.equal(a11yEvaluators["a11y.lang"](stubRule("a11y.lang"), m()).level, "pass");
  assert.equal(a11yEvaluators["a11y.title"](stubRule("a11y.title"), m({ title: "  " })).level, "fail");
  const ts = stubRule("a11y.target-size", { minPx: 24 });
  assert.equal(a11yEvaluators["a11y.target-size"](ts, m({ targets: [{ selector: "button", label: "x", w: 16, h: 16 }] })).level, "fail");
  assert.equal(a11yEvaluators["a11y.target-size"](ts, m()).level, "pass");
  assert.equal(a11yEvaluators["a11y.target-size"](stubRule("a11y.target-size"), m()), null);
});

test("evaluators: headings hint on a missing h1 or a skipped level", () => {
  const rule = stubRule("a11y.headings", undefined, { origin: "hypothesis", status: "hypothesis" });
  assert.equal(a11yEvaluators["a11y.headings"](rule, m({ headings: [{ level: 2, text: "x" }] })).level, "hint");
  assert.equal(a11yEvaluators["a11y.headings"](rule, m({ headings: [{ level: 1, text: "a" }, { level: 3, text: "b" }] })).level, "hint");
  assert.equal(a11yEvaluators["a11y.headings"](rule, m({ headings: [{ level: 1, text: "a" }, { level: 2, text: "b" }, { level: 4, text: "c" }, { level: 2, text: "d" }] })).level, "hint");
  assert.equal(a11yEvaluators["a11y.headings"](rule, m({ headings: [{ level: 1, text: "a" }, { level: 2, text: "b" }, { level: 3, text: "c" }, { level: 2, text: "d" }] })).level, "pass");
});

test("evaluators: generic links are a hint under a hypothesis rule", () => {
  const rule = stubRule("a11y.generic-links", { phrases: ["click here"] }, { origin: "hypothesis", status: "hypothesis" });
  const f = a11yEvaluators["a11y.generic-links"](rule, m({ genericLinks: [{ selector: "a", text: "Click here" }] }));
  assert.equal(f.level, "hint");
  assert.equal(a11yEvaluators["a11y.generic-links"](stubRule("a11y.generic-links"), m()), null);
});

test("a11y-inline: links inside a sentence and native checkboxes are exempt; stacked block links are reported", { skip: noBrowser }, async () => {
  const r = await measure("a11y-inline.html");
  // inl and inl2 (in a sentence) and cb, cb2 (native size, isolated drawn box) are not reported.
  // s1 s2: stacked block links. n1 n2: the only words sit in a nested block. b1 b2: block-level links in a text-bearing parent.
  // k1 k2: native checkboxes the author sized inline. c1 c2: sized by a class rule in a stylesheet.
  assert.deepEqual(
    r.targets.map((t) => t.selector).sort(),
    ["a#b1", "a#b2", "a#n1", "a#n2", "a#s1", "a#s2", "input#c1", "input#c2", "input#k1", "input#k2"],
  );
  assert.ok(r.targets.every((t) => t.h < 24));
});

test("a11y-headings: a visually hidden h1 counts, role=heading takes aria-level, display none and aria-hidden do not", { skip: noBrowser }, async () => {
  const r = await measure("a11y-headings.html");
  assert.deepEqual(r.headings.map((h) => h.level), [1, 2, 2]);
  assert.ok(r.headings[0].text.includes("real h1"));
  assert.equal(a11yEvaluators["a11y.headings"](stubRule("a11y.headings"), { width: 1000, a11y: r }).level, "pass");
});

// Part 2: keyboard focus, reflow, text spacing. The values are fixtures; the kit's come from the rule data.
const SPACING = { lineHeight: 1.5, paragraphSpacing: 2, letterSpacing: 0.12, wordSpacing: 0.16 };
const RULES2 = [
  stubRule("a11y.focus-visible"),
  stubRule("a11y.focus-obscured"),
  stubRule("a11y.reflow", { width: 320 }),
  stubRule("a11y.text-spacing", SPACING),
];

// Like the check command's context: once() shares a result per key, openPage opens extra pages.
async function measure2(name, rules = RULES2, width = 1000) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const opened = [];
  const cache = new Map();
  const ctx = {
    width,
    target: file,
    rules,
    once: (key, fn) => {
      if (!cache.has(key)) cache.set(key, Promise.resolve().then(fn));
      return cache.get(key);
    },
    openPage: async (o = {}) => {
      const p = await openTarget(browser, file, o.width ?? width, { still: o.still });
      opened.push(p.context());
      return p;
    },
  };
  const page = await openTarget(browser, file, width);
  try {
    return await measureA11y(page, ctx);
  } finally {
    await page.context().close();
    for (const c of opened) await c.close().catch(() => {});
  }
}

test("a11y-focus: no indicator is invisible, a ring is not; fully covered is obscured, half covered is not", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-focus.html");
  const inv = r.focus.invisible.map((x) => x.selector);
  const obs = r.focus.obscured.map((x) => x.selector);
  assert.equal(r.focus.checked, 4, JSON.stringify(r.focus));
  assert.ok(inv.includes("button#nofocus"), inv.join());
  assert.ok(!inv.includes("button#ring"), inv.join());
  assert.ok(!inv.includes("a#half"), inv.join());
  assert.deepEqual(obs, ["a#under"]);
  assert.equal(r.focus.obscured[0].label, "Under the header");
});

test("a11y-focus-scrolled: the picture is taken where the page scrolled to", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-focus-scrolled.html");
  assert.equal(r.focus.checked, 3);
  assert.deepEqual(r.focus.invisible.map((x) => x.selector), ["button#far"]);
  assert.deepEqual(r.focus.obscured, []);
});

test("a11y-focus-frame: Tab presses inside an iframe are not a trap; the control after it is checked", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-focus-frame.html");
  assert.ok(!r.notes.some((n) => /trap/i.test(n)), r.notes.join(" | "));
  assert.ok(r.focus.invisible.some((x) => x.selector === "button#last"), JSON.stringify(r.focus));
  assert.ok(r.focus.checked >= 2, JSON.stringify(r.focus));
});

test("a11y-spacing-ticker: a duplicated list clipped away or aria-hidden is not an overlap", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-spacing-ticker.html");
  assert.deepEqual(r.textSpacing.overlapped, []);
});

test("focus budget is shared by every width of a check", { skip: noBrowser }, async () => {
  const file = fileURLToPath(new URL("./fixtures/pages/a11y-focus.html", import.meta.url));
  const opened = [];
  const cache = new Map([["a11y.focus-budget", Promise.resolve({ spentMs: 1e9 })]]);
  const ctx = {
    width: 1000,
    rules: [stubRule("a11y.focus-visible")],
    once: (key, fn) => (cache.has(key) ? cache.get(key) : (cache.set(key, Promise.resolve().then(fn)), cache.get(key))),
    openPage: async (o = {}) => {
      const p = await openTarget(browser, file, 1000, { still: o.still });
      opened.push(p.context());
      return p;
    },
  };
  const page = await openTarget(browser, file, 1000);
  try {
    const r = await measureA11y(page, ctx);
    assert.equal(r.focus.checked, 0);
    assert.ok(r.notes.some((n) => /limit/.test(n)), r.notes.join(" | "));
  } finally {
    await page.context().close();
    for (const c of opened) await c.close().catch(() => {});
  }
});

test("a11y-focus-trap: a Tab handler that holds focus stops the pass with a note", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-focus-trap.html");
  assert.ok(r.focus.checked <= 2, JSON.stringify(r.focus));
  assert.ok(r.notes.some((n) => /trap/i.test(n)), r.notes.join(" | "));
});

test("plain page: nothing focusable, nothing checked, no throw", { skip: noBrowser }, async () => {
  const r = await measure2("plain.html");
  assert.equal(r.focus.checked, 0);
  assert.deepEqual(r.focus.invisible, []);
  assert.deepEqual(r.focus.obscured, []);
  assert.equal(r.reflow.offenders.length, 0);
  assert.deepEqual(r.textSpacing.clipped, []);
});

test("a11y-reflow: a fixed 600 px block is an offender at 320 px; a data table and an inner scroller are not", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-reflow.html");
  assert.equal(r.reflow.width, 320);
  assert.ok(r.reflow.scrollWidth > 320);
  assert.ok(r.reflow.offenders.includes("div.wide"), r.reflow.offenders.join());
  assert.ok(!r.reflow.offenders.some((s) => /^(table|tr|td|tbody)/.test(s)), r.reflow.offenders.join());
  assert.ok(!r.reflow.offenders.some((s) => s.includes("inside") || s.includes("scroller")), r.reflow.offenders.join());
});

test("a11y-spacing: a fixed-height box clips after the spacing values, an auto-height box does not", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-spacing.html");
  assert.ok(r.textSpacing.clipped.some((c) => c.selector === "div.box"), JSON.stringify(r.textSpacing));
  assert.ok(!r.textSpacing.clipped.some((c) => c.selector === "div.fine"), JSON.stringify(r.textSpacing));
  assert.ok(r.textSpacing.overlapped.some((o) => o.selector.includes("div.a") && o.selector.includes("div.b")), JSON.stringify(r.textSpacing));
});

test("a11y-reflow-motion: an entrance slide, an endless spin and closed drawers do not fail; a real overflow does", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-reflow-motion.html", [stubRule("a11y.reflow", { width: 320 })]);
  assert.deepEqual(r.reflow.offenders, ["div.wide"]);
  assert.ok(r.notes.some((n) => /endless animation/.test(n)), r.notes.join(" | "));
});

test("a11y-spacing-cards: cards stacked before the override are not an overlap; text spilling into the next block is", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-spacing-cards.html", [stubRule("a11y.text-spacing", SPACING)]);
  const pairs = r.textSpacing.overlapped.map((o) => o.selector);
  assert.deepEqual(pairs, ["div.tight and div.next"], JSON.stringify(r.textSpacing));
  // A clipping box inside aria-hidden is cut off too, but it is not listed; the visible twin is.
  const clipped = r.textSpacing.clipped.map((c) => c.selector);
  assert.ok(clipped.includes("div.shown-clip"), JSON.stringify(r.textSpacing));
  assert.ok(!clipped.includes("div.hidden-clip"), JSON.stringify(r.textSpacing));
});

test("a11y-focus-rings: a ring on the card or on a stretched ::after counts; an animated canvas or a ticking clock is not a ring", { skip: noBrowser }, async () => {
  const r = await measure2("a11y-focus-rings.html", [stubRule("a11y.focus-visible")]);
  assert.equal(r.focus.checked, 4, JSON.stringify(r.focus));
  assert.deepEqual(r.focus.invisible.map((x) => x.selector), ["button#canvas", "button#ticker"]);
});

test("part 2 passes are skipped without their rules or without openPage",{ skip: noBrowser }, async () => {
  const r = await measure("a11y-focus.html");
  assert.equal(r.focus, null);
  assert.equal(r.reflow, null);
  assert.equal(r.textSpacing, null);
  const only = await measure2("a11y-focus.html", [stubRule("a11y.reflow", { width: 320 })]);
  assert.equal(only.focus, null);
  assert.equal(only.textSpacing, null);
  assert.ok(only.reflow);
});

const f2 = (over) => ({ width: 1000, a11y: { notes: [], focus: null, reflow: null, textSpacing: null, ...over } });

test("evaluators part 2: focus visible and obscured", () => {
  const fv = a11yEvaluators["a11y.focus-visible"];
  const fo = a11yEvaluators["a11y.focus-obscured"];
  const sv = stubRule("a11y.focus-visible");
  const so = stubRule("a11y.focus-obscured");
  assert.equal(fv(sv, f2({})), null);
  assert.equal(fv(sv, { width: 1000 }), null);
  // Nothing compared is not a pass: the rule is skipped (the measurer says so in a note).
  const none = { checked: 0, invisible: [], obscured: [] };
  assert.equal(fv(sv, f2({ focus: none })), null);
  assert.equal(fv(sv, f2({ focus: { checked: 2, judged: 0, invisible: [], obscured: [] } })), null);
  const ok = fv(sv, f2({ focus: { checked: 2, judged: 2, invisible: [], obscured: [] } }));
  assert.equal(ok.level, "pass");
  assert.ok(ok.message.includes("2 compared"), ok.message);
  const bad = { checked: 3, invisible: [{ selector: "button#x", label: "X" }], obscured: [{ selector: "a#y", label: "Y" }] };
  const a = fv(sv, f2({ focus: bad }));
  assert.equal(a.level, "fail");
  assert.ok(a.evidence[0].includes("button#x"));
  assert.equal(fo(so, f2({ focus: bad })).level, "fail");
  assert.equal(fo(so, f2({ focus: { ...bad, obscured: [] } })).level, "pass");
  assert.equal(fo(so, f2({})), null);
});

test("evaluators part 2: reflow and text spacing", () => {
  const re = a11yEvaluators["a11y.reflow"];
  const rule = stubRule("a11y.reflow", { width: 320 });
  assert.equal(re(rule, f2({})), null);
  assert.equal(re(stubRule("a11y.reflow"), f2({ reflow: { width: 320, scrollWidth: 600, offenders: ["div.a"] } })), null);
  assert.equal(re(rule, f2({ reflow: { width: 320, scrollWidth: 600, offenders: ["div.a"] } })).level, "fail");
  assert.equal(re(rule, f2({ reflow: { width: 320, scrollWidth: 320, offenders: [] } })).level, "pass");
  assert.equal(re(rule, f2({ reflow: { width: 320, scrollWidth: 700, offenders: [] } })).level, "pass");
  assert.equal(re(rule, f2({ reflow: { width: 320, scrollWidth: 320, offenders: ["div.a"] } })).level, "pass");
  // Measured once at the reflow width, whatever the check width: the finding says so.
  assert.deepEqual(re(rule, f2({ reflow: { width: 320, scrollWidth: 600, offenders: ["div.a"] } })).measuredAt, [320]);

  const ts = a11yEvaluators["a11y.text-spacing"];
  const tr = stubRule("a11y.text-spacing", SPACING);
  assert.equal(ts(tr, f2({})), null);
  assert.equal(ts(stubRule("a11y.text-spacing", { lineHeight: 1.5 }), f2({ textSpacing: { clipped: [], overlapped: [] } })), null);
  assert.equal(ts(tr, f2({ textSpacing: { clipped: [], overlapped: [] } })).level, "pass");
  const c = ts(tr, f2({ textSpacing: { clipped: [{ selector: "div.box", text: "hello" }], overlapped: [] } }));
  assert.equal(c.level, "fail");
  assert.ok(c.evidence[0].includes("div.box"));
  assert.equal(ts(tr, f2({ textSpacing: { clipped: [], overlapped: [{ selector: "p.a and p.b", text: "x" }] } })).level, "fail");
});

// AP6: large images all marked decorative. The cutoff is a fixture value here; the kit's comes from the rule data.
const DECO = stubRule("a11y.decorative-images", { minSidePx: 120 }, { id: "AP6", origin: "hypothesis", status: "hypothesis", hypothesis: "H2" });
const DECO_HINT = '5 large images, all marked decorative (alt=""). If one carries content (a product, a person, a proof), give it a text alternative.';

test('AP6 hints when the product photo and four portraits are all alt=""', { skip: noBrowser }, async () => {
  const r = await measure("decorative-photos.html", [DECO]);
  assert.deepEqual(r.largeImages.map((i) => i.selector), ["img.product", "img#face1", "img#face2", "img#face3", "img#face4"]);
  assert.ok(r.largeImages.every((i) => i.decorative));
  assert.deepEqual([r.largeImages[0].widthPx, r.largeImages[0].heightPx], [400, 400]);
  const f = a11yEvaluators["a11y.decorative-images"](DECO, { width: 1000, a11y: r });
  assert.equal(f.level, "hint");
  assert.ok(f.message.includes(DECO_HINT), f.message);
  assert.deepEqual(f.evidence, ["img.product", "img#face1", "img#face2", "img#face3", "img#face4"]);
});

test('AP6 reads a photo with alt="" inside a wrapper with role img and a name as named, not decorative', { skip: noBrowser }, async () => {
  // The name sits on the wrapper so it is read once; an unnamed wrapper leaves the photo decorative.
  const r = await measure("named-photo.html", [DECO]);
  assert.deepEqual(r.largeImages.map((i) => [i.selector, i.decorative]), [["img#face", false], ["img#bare", true], ["img#bench", false]]);
  assert.equal(a11yEvaluators["a11y.decorative-images"](DECO, { width: 1000, a11y: r }).level, "pass");
});

test("AP6 passes when one large image has alt text", () => {
  const img = (selector, decorative) => ({ selector, src: "a.png", decorative, widthPx: 200, heightPx: 200 });
  const f = a11yEvaluators["a11y.decorative-images"](DECO, m({ largeImages: [img("img.a", true), img("img.b", false)] }));
  assert.equal(f.level, "pass");
  assert.ok(f.message.includes("Of 2 large images, 1 is not marked decorative."), f.message);
});

test("AP6 pass says what was read: an image with no alt attribute is not marked decorative, not described", () => {
  // infoOf gives decorative false for an img without alt; AP1 reports the missing alternative.
  const noAlt = { selector: "img.noalt", src: "a.png", decorative: false, widthPx: 200, heightPx: 200 };
  const deco = { selector: "img.deco", src: "b.png", decorative: true, widthPx: 200, heightPx: 200 };
  const f = a11yEvaluators["a11y.decorative-images"](DECO, m({ largeImages: [noAlt, deco, { ...noAlt, selector: "img.noalt2" }] }));
  assert.equal(f.level, "pass");
  assert.equal(f.message, "Of 3 large images, 2 are not marked decorative.");
});

test("AP6 ignores images smaller than minSidePx", { skip: noBrowser }, async () => {
  const r = await measure("decorative-photos.html", [DECO]);
  assert.ok(!r.largeImages.some((i) => /icon|thumb|hidden/.test(i.selector)), JSON.stringify(r.largeImages));
  const big = await measure("decorative-photos.html", [stubRule("a11y.decorative-images", { minSidePx: 300 })]);
  assert.deepEqual(big.largeImages.map((i) => i.selector), ["img.product"]);
});

test("AP6 says nothing on a page with no large image", { skip: noBrowser }, async () => {
  const r = await measure("plain.html", [DECO]);
  assert.deepEqual(r.largeImages, []);
  assert.equal(a11yEvaluators["a11y.decorative-images"](DECO, { width: 1000, a11y: r }), null);
  // Without the rule's cutoff the images are not read and the evaluator stays silent.
  const none = await measure("decorative-photos.html", []);
  assert.deepEqual(none.largeImages, []);
  assert.equal(a11yEvaluators["a11y.decorative-images"](stubRule("a11y.decorative-images"), m({ largeImages: [{ selector: "img", src: "", decorative: true, widthPx: 200, heightPx: 200 }] })), null);
});

test("AP2 at 320 is unchanged by AP5", { skip: noBrowser }, async () => {
  const rule = stubRule("a11y.reflow", { width: 320 });
  const r = await measure2("sideways-390.html", [rule], 390);
  assert.equal(r.reflow.width, 320);
  assert.deepEqual(r.reflow.offenders, ["div.strip"]);
  const f = a11yEvaluators["a11y.reflow"](rule, { width: 390, a11y: r });
  assert.equal(f.level, "fail");
  assert.deepEqual(f.measuredAt, [320]);
  assert.equal(f.message, "At 320 px the page scrolls sideways (content 398 px wide).");
});

// CR14: large images shown recolored. The list is a fixture value here; the kit's comes from the rule data.
const TREAT = stubRule("a11y.image-treatment", { filters: ["grayscale", "sepia", "saturate", "hue-rotate", "invert", "contrast", "brightness", "url"], blends: true }, { id: "CR14", area: "content", origin: "hypothesis", status: "hypothesis", hypothesis: "H11" });
const TREAT_SIDE = stubRule("a11y.decorative-images", { minSidePx: 120 });

test("CR14 hints on a portrait in grayscale with multiply", { skip: noBrowser }, async () => {
  const r = await measure("proof-duotone.html", [TREAT, TREAT_SIDE]);
  const by = Object.fromEntries(r.largeImages.map((i) => [i.selector, i.treatment]));
  assert.equal(by["img.portrait"], "grayscale, contrast, mix-blend-mode multiply");
  const f = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: r });
  assert.equal(f.level, "hint");
  assert.ok(
    f.message.startsWith("1 large image is shown recolored: img.portrait \"Customer portrait\" (grayscale, contrast, mix-blend-mode multiply). If one is proof (a customer, a result, the product as received), it may read as staged; keep proof close to the original or declare the treatment."),
    f.message,
  );
});

test("CR14 ignores drop-shadow, small images and a filter above the section", { skip: noBrowser }, async () => {
  const r = await measure("proof-duotone.html", [TREAT, TREAT_SIDE]);
  const by = Object.fromEntries(r.largeImages.map((i) => [i.selector, i.treatment]));
  assert.equal(by["img.shadow"], null);
  assert.equal(by["img.plain"], null);
  assert.equal(by["img.outside"], null);
  assert.ok(!("img.small" in by), JSON.stringify(by));
});

test("CR14 skips a filter function at its identity value; url() always counts", { skip: noBrowser }, async () => {
  const r = await measure("identity-filters.html", [TREAT, TREAT_SIDE]);
  const by = Object.fromEntries(r.largeImages.map((i) => [i.selector, i.treatment]));
  assert.deepEqual(by, { "img.identity": null, "img.mixed": "sepia", "img.svg": "url" });
});

test("CR14 says when the large images read were capped", () => {
  const img = (selector, treatment) => ({ selector, src: "", decorative: false, widthPx: 300, heightPx: 300, treatment });
  const capped = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: { largeImages: [img("img.a", "sepia"), img("img.b", null)], totalLarge: 5 } });
  assert.ok(capped.message.startsWith("1 large image is shown recolored, of the first 2 large images read: img.a (sepia). "), capped.message);
  const none = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: { largeImages: [img("img.b", null)], totalLarge: 5 } });
  assert.equal(none.message, "No large image is shown recolored by a filter or a blend mode, of the first 1 large image read.");
  const all = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: { largeImages: [img("img.a", "sepia")], totalLarge: 1 } });
  assert.ok(all.message.startsWith("1 large image is shown recolored: img.a (sepia). "), all.message);
});

test("CR14 passes untreated large images and is silent without large images", { skip: noBrowser }, async () => {
  const r = await measure("decorative-photos.html", [TREAT, TREAT_SIDE]);
  assert.ok(r.largeImages.every((i) => i.treatment === null));
  const f = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: r });
  assert.equal(f.level, "pass");
  assert.equal(f.message, "No large image is shown recolored by a filter or a blend mode.");
  const none = await measure("plain.html", [TREAT, TREAT_SIDE]);
  assert.equal(a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: none }), null);
});

test("CR14 reads blends only when the rule says so, and notes a missing large-image cutoff", { skip: noBrowser }, async () => {
  const noBlend = stubRule("a11y.image-treatment", { ...TREAT.threshold, blends: false });
  const r = await measure("proof-duotone.html", [noBlend, TREAT_SIDE]);
  assert.equal(r.largeImages.find((i) => i.selector === "img.portrait").treatment, "grayscale, contrast");
  const alone = await measure("proof-duotone.html", [TREAT]);
  assert.deepEqual(alone.largeImages, []);
  assert.ok(alone.notes.includes("Treated images were not read: the large image size comes from rule AP6, which was not part of this run."), alone.notes.join("\n"));
});

test("a11y registry lists the image-treatment measure and its threshold", () => {
  const a11y = MEASURERS.find((x) => x.name === "a11y");
  assert.ok(a11y.ids.includes("a11y.image-treatment"));
  assert.equal(needsThreshold("a11y.image-treatment"), true);
});

test("CR14 names an image by its alt", { skip: noBrowser }, async () => {
  const r = await measure("proof-named.html", [TREAT, TREAT_SIDE]);
  assert.equal(r.largeImages[0].alt, "Maria at the studio");
  const f = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: r });
  assert.ok(f.evidence.includes('img "Maria at the studio" (sepia)'), JSON.stringify(f.evidence));
  assert.ok(f.message.includes('img "Maria at the studio" (sepia)'), f.message);
});

test("CR14 names an image with empty alt by its file name", { skip: noBrowser }, async () => {
  const r = await measure("proof-named.html", [TREAT, TREAT_SIDE]);
  assert.equal(r.largeImages[1].alt, "");
  const f = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: r });
  assert.ok(f.evidence.includes("img team photo.jpg (sepia)"), JSON.stringify(f.evidence));
  const bare = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: { largeImages: [{ selector: "img", src: "", alt: "", decorative: true, widthPx: 300, heightPx: 300, treatment: "sepia" }] } });
  assert.ok(bare.evidence.includes("img (sepia)"), JSON.stringify(bare.evidence));
});

test("filters: a drop-shadow with a color argument keeps the grayscale after it; two nested levels and a quoted parenthesis do not hide the function after them", { skip: noBrowser }, async () => {
  const r = await measure("proof-named.html", [TREAT, TREAT_SIDE]);
  const by = Object.fromEntries(r.largeImages.map((i) => [i.selector, i.treatment]));
  assert.equal(by["img.shaded"], "grayscale");
  // Two levels of parentheses inside one function, then a color filter after it.
  assert.equal(by["img.deep"], "url, grayscale");
  // An unbalanced parenthesis inside quotes does not count toward the depth.
  assert.equal(by["img.quoted"], "url, grayscale");
});

test("CR14 file names: data: has none, a host-only address has none, a long path is read whole, spaces collapse", { skip: noBrowser }, async () => {
  const r = await measure("proof-named.html", [TREAT, TREAT_SIDE]);
  const by = Object.fromEntries(r.largeImages.map((i) => [i.selector, i.fileName]));
  assert.equal(by["img.datauri"], "");
  assert.equal(by["img.rootonly"], "");
  assert.equal(by["img.longpath"], "long-name.jpg");
  assert.equal(by["img.spaced"], "a b.jpg");
  const f = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: r });
  assert.ok(f.evidence.includes("img.datauri (sepia)"), JSON.stringify(f.evidence));
  assert.ok(f.evidence.includes("img.rootonly (sepia)"), JSON.stringify(f.evidence));
  assert.ok(f.evidence.includes("img.longpath long-name.jpg (sepia)"), JSON.stringify(f.evidence));
  assert.ok(f.evidence.includes("img.spaced a b.jpg (sepia)"), JSON.stringify(f.evidence));
});

test("CR14 names an image with no source by its selector, not by the page", { skip: noBrowser }, async () => {
  const r = await measure("proof-named.html", [TREAT, TREAT_SIDE]);
  const img = r.largeImages.find((i) => i.selector === "img.nosrc");
  assert.ok(img, JSON.stringify(r.largeImages.map((i) => i.selector)));
  assert.equal(img.fileName, "");
  const f = a11yEvaluators["a11y.image-treatment"](TREAT, { width: 1000, a11y: r });
  assert.ok(f.evidence.includes("img.nosrc (sepia)"), JSON.stringify(f.evidence));
  assert.ok(!f.evidence.some((e) => e.includes("proof-named.html")), JSON.stringify(f.evidence));
});
