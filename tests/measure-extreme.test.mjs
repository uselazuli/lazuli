import "./helpers/home.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse, stringify } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { measureExtreme } from "../src/measure/extreme.mjs";
import { extremeEvaluators } from "../src/report/evaluators/extreme.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const DIR = fileURLToPath(new URL("./fixtures/extreme/", import.meta.url));
const fixture = (name) => path.join(DIR, name);
const stubFile = fileURLToPath(new URL("../scripts/stub-rules/content.yaml", import.meta.url));
const kitArea = fileURLToPath(new URL("../rules/content", import.meta.url));
const SCRIPT_FREE = "A script-free copy of the page was used: content that a script would change after load, and the app's own empty state, are not in it.";
const NO_LIST = "No list was found outside navigation, so the empty, one-item and many-items cases did not run.";
const LONG = "long Portuguese text in every label, heading and paragraph";
const GROWTH = "every text 1.3 times longer, as when the language changes";

// The extreme stub rules as a loadable area (as tests/measure-content.test.mjs loads the content ones).
const stubs = parse(await fs.readFile(stubFile, "utf8")).filter((r) => r.measure.startsWith("extreme."));
const rules = stubs.map((r, i) => ({
  id: `SX${i + 1}`,
  name: r.name,
  area: "content",
  moment: "review",
  skill: "lazuli-content-interface-writing",
  rule: "A stub rule.",
  why: "A stub needs one rule.",
  origin: r.origin,
  source: "Stub source",
  when_to_break: "Never.",
  break_effect: "None.",
  test: "check-design reads it.",
  example: "A stub.",
  counterexample: "Not a stub.",
  measure: r.measure,
  ...(r.status ? { status: r.status, hypothesis: "H7" } : {}),
  ...(r.threshold ? { threshold: r.threshold } : {}),
}));
const ruleFor = (measure) => rules.find((r) => r.measure === measure);
const nameOf = (measure) => ruleFor(measure).name;

let rulesDir;
let previous;
before(async () => {
  rulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-extreme-rules-"));
  await fs.mkdir(path.join(rulesDir, "content"));
  const area = (await fs.readFile(path.join(kitArea, "_area.yaml"), "utf8")).replace("prefixes: [CW, CV, CR]", "prefixes: [SX]");
  await fs.writeFile(path.join(rulesDir, "content", "_area.yaml"), area);
  await fs.copyFile(path.join(kitArea, "HYPOTHESES.md"), path.join(rulesDir, "content", "HYPOTHESES.md"));
  await fs.writeFile(path.join(rulesDir, "content", "stub.yaml"), stringify(rules));
  previous = process.env.LAZULI_RULES_DIR;
  process.env.LAZULI_RULES_DIR = rulesDir;
});
after(async () => {
  if (previous === undefined) delete process.env.LAZULI_RULES_DIR;
  else process.env.LAZULI_RULES_DIR = previous;
  if (rulesDir) await fs.rm(rulesDir, { recursive: true, force: true });
});

const cache = new Map();
async function run(name, widths = [1440]) {
  const key = `${name} ${widths.join(",")}`;
  if (cache.has(key)) return cache.get(key);
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-extreme-"));
  try {
    const result = await checkDesign({ target: fixture(name), widths, cwd, browser: await sharedBrowser() });
    cache.set(key, result);
    return result;
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
const findingOf = (result, measure, width = 1440) => result.findings.find((f) => f.ruleId === ruleFor(measure).id && f.width === width);
const reportOf = (result, width = 1440) => result.measures.find((m) => m.width === width).extreme;
const show = (result) => JSON.stringify({ findings: result.findings, report: result.measures.map((m) => m.extreme), errors: result.measures.map((m) => m.errors) }, null, 1);

// A ctx built in the test: openPage as check-design builds it, with an optional test route
// registered before the measurer's own prepare; every context opened and closed is counted.
function ctxFor(target, width, { route = null, ...extra } = {}) {
  const counts = { opened: 0, closed: 0 };
  const ctx = {
    width,
    target,
    cwd: process.cwd(),
    rules,
    ...extra,
    openPage: async (o = {}) =>
      openTarget(await sharedBrowser(), target, o.width ?? width, {
        still: o.still,
        bare: o.bare,
        noScript: o.noScript,
        navigate: o.navigate,
        prepare: async (c) => {
          counts.opened += 1;
          c.on("close", () => (counts.closed += 1));
          if (route) await c.route("**/*", route);
          await o.prepare?.(c);
        },
      }),
  };
  return { ctx, counts };
}

// Serves http://extreme.example/<name> from tests/fixtures/extreme and aborts every other host; every request
// it sees is logged.
function fixtureRoute(log) {
  return async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    log.push({ method: req.method(), type: req.resourceType(), url: req.url() });
    if (u.hostname !== "extreme.example") return route.abort();
    const file = path.join(DIR, decodeURIComponent(u.pathname.slice(1)));
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, path: file });
  };
}

async function settled(counts) {
  for (let i = 0; i < 50 && counts.opened !== counts.closed; i++) await new Promise((r) => setTimeout(r, 100));
}

// A growth reading as the measurer writes it, for the evaluator alone.
const grown = (breaks) => ({ width: 1440, extreme: { cases: { growth: { ran: true, breaks: { overflowX: null, spills: [], cut: [], lost: [], overlaps: [], wide: [], restBleeds: 0, ...breaks } } } } });
const t = (id, selector, text, bleedsAtRest = false, extra = {}) => ({ id, selector, text, bleedsAtRest, ...extra });

test("CR7 evidence has one line per element", () => {
  const a = t("4", "h2.title", "Plans");
  const b = t("9", "p.lede", "Pick one");
  const w = t("2", "h1.word", "2026", true);
  const f = extremeEvaluators["extreme.growth"](ruleFor("extreme.growth"), grown({
    overflowX: 120,
    spills: [a],
    cut: [{ ...a, cut: "ellipsis" }, { ...b, cut: "cut" }],
    overlaps: [[a, b]],
    wide: [w, a],
    restBleeds: 1,
  }));
  assert.equal(f.level, "hint");
  assert.equal(f.message, `With ${GROWTH}, things break at 1440 px: the page scrolls sideways by 120 px, 1 text spills out of its box, 2 texts are cut, 1 pair of texts overlaps. (hypothesis H7, content)`);
  assert.deepEqual(f.evidence, [
    'h2.title "Plans": spills, cut with an ellipsis, overlaps "Pick one", runs past the right edge',
    'p.lede "Pick one": cut, overlaps "Plans"',
    'h1.word "2026": runs past the right edge (bleeds at rest)',
  ]);
  assert.deepEqual(f.moves, { UC1: { holds: false, detail: "2 of 3 elements that break do not bleed at rest: h2.title, p.lede" } });
});

test("UC1 holds when every element that breaks bleeds at rest, and reads as absent when no text crosses the edge at rest", () => {
  const rule = ruleFor("extreme.growth");
  const w = t("2", "h1.word", "2026", true);
  const only = extremeEvaluators["extreme.growth"](rule, grown({ overflowX: 200, wide: [w], restBleeds: 1 }));
  assert.equal(only.level, "hint");
  assert.deepEqual(only.evidence, ['h1.word "2026": runs past the right edge (bleeds at rest)']);
  assert.deepEqual(only.moves, { UC1: { holds: true, detail: "the elements that break are the ones that already bleed at rest: h1.word" } });
  // A sideways scroll no listed element accounts for does not hold.
  const unnamed = extremeEvaluators["extreme.growth"](rule, grown({ overflowX: 200, restBleeds: 1 }));
  assert.deepEqual(unnamed.moves, { UC1: { holds: false, detail: "no element was named for the sideways scroll" } });
  const unexplained = extremeEvaluators["extreme.growth"](rule, grown({ overflowX: 200, spills: [w], restBleeds: 1 }));
  assert.deepEqual(unexplained.moves, { UC1: { holds: false, detail: "no element was named for the sideways scroll" } });
  // A page that hides its sideways overflow does not scroll: the clipped extent is said apart and gates the move.
  const clipped = extremeEvaluators["extreme.growth"](rule, grown({ clippedX: 300, wide: [w], restBleeds: 1 }));
  assert.equal(clipped.message, `With ${GROWTH}, things break at 1440 px: 300 px of text runs past the clipped right edge. (hypothesis H7, content)`);
  assert.deepEqual(clipped.moves, { UC1: { holds: true, detail: "the elements that break are the ones that already bleed at rest: h1.word" } });
  const clippedUnnamed = extremeEvaluators["extreme.growth"](rule, grown({ clippedX: 300, restBleeds: 1 }));
  assert.deepEqual(clippedUnnamed.moves, { UC1: { holds: false, detail: "no element was named for the text past the clipped right edge" } });
  // A page where no text crosses the edge at rest is read: the move is absent there.
  const absent = extremeEvaluators["extreme.growth"](rule, grown({ cut: [t("4", "p.a", "A", false, { cut: "cut" })], restBleeds: 0 }));
  assert.equal(absent.level, "hint");
  assert.deepEqual(absent.moves, { UC1: { holds: false, absent: true, detail: "no text crosses the edge of the view at rest" } });
  const sideways = extremeEvaluators["extreme.growth"](rule, grown({ overflowX: 200, cut: [t("4", "p.a", "A", false, { cut: "cut" })], restBleeds: 0, restSideways: true }));
  assert.deepEqual(sideways.moves, { UC1: { holds: false, absent: true, detail: "the page scrolls sideways at rest, and a text past the edge of a scrolling page is not a bleed" } });
  // A reading without the bleed count gives no reading, so a declaration says it was not measured.
  for (const restBleeds of [null, undefined]) {
    const none = extremeEvaluators["extreme.growth"](rule, grown({ cut: [t("4", "p.a", "A", false, { cut: "cut" })], restBleeds }));
    assert.equal(none.level, "hint");
    assert.equal(none.moves, undefined, String(restBleeds));
  }
  assert.equal(extremeEvaluators["extreme.growth"](rule, grown({ restBleeds: 1 })).moves, undefined, "a pass reads no move");
});

test("bleed-word: the growth and long-text hints name only the bleeding word", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("bleed-word.html");
  for (const [measure, kind] of [["extreme.growth", "growth"], ["extreme.long-text", "long-text"]]) {
    const f = findingOf(result, measure);
    assert.equal(f?.level, "hint", show(result));
    // html hides the overflow: the page cannot scroll, so the grown word is read past the clipped edge.
    const clippedX = reportOf(result).cases[kind].breaks.clippedX;
    assert.ok(clippedX > 0, show(result));
    assert.ok(f.message.includes(`things break at 1440 px: ${Math.round(clippedX)} px of text runs past the clipped right edge. `), f.message);
    assert.ok(!f.message.includes("scrolls sideways"), f.message);
    assert.deepEqual(f.evidence, ['h1.word "2026": runs past the right edge (bleeds at rest)'], measure);
    assert.deepEqual(f.moves, { UC1: { holds: true, detail: "the elements that break are the ones that already bleed at rest: h1.word" } }, measure);
  }
});

test("bleed-word-scroll: a word that scrolls the page sideways at rest does not bleed, so UC1 reads as absent", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("bleed-word-scroll.html");
  for (const measure of ["extreme.growth", "extreme.long-text"]) {
    const f = findingOf(result, measure);
    assert.equal(f?.level, "hint", show(result));
    assert.deepEqual(f.evidence, ['h1.word "2026": runs past the right edge'], measure);
    assert.deepEqual(f.moves, { UC1: { holds: false, absent: true, detail: "the page scrolls sideways at rest, and a text past the edge of a scrolling page is not a bleed" } }, measure);
  }
});

test("tight-label gives the growth hint at 1440 px naming \"Pending\" as cut", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("tight-label.html");
  const f = findingOf(result, "extreme.growth");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith(`With ${GROWTH}, things break at 1440 px: `), f.message);
  assert.ok(f.evidence.includes('span.status "Pending": cut'), f.evidence.join("\n"));
  assert.ok(reportOf(result).notes.includes(SCRIPT_FREE));
});

test("fixed-card gives the long-text hint with a cut text and one cut away", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("fixed-card.html");
  const f = findingOf(result, "extreme.long-text");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith(`With ${LONG}, things break at 1440 px: `), f.message);
  assert.ok(f.message.includes("1 text is cut away entirely"), f.message);
  assert.ok(f.evidence.some((e) => e.endsWith(": cut")), f.evidence.join("\n"));
  assert.ok(f.evidence.includes('a "See details": cut away'), f.evidence.join("\n"));
});

// The brief expected a pass at 1440 px; five links of the 52-character long label in one nowrap row are wider
// than 1440 px, so the case scrolls sideways there too, by less (fixture unchanged).
test("nowrap-nav gives the long-text hint at 390 px with the sideways scroll, and a smaller one at 1440 px", { skip: noBrowser, timeout: 180000 }, async () => {
  const result = await run("nowrap-nav.html", [1440, 390]);
  const sideways = (f) => Number(/the page scrolls sideways by (\d+) px/.exec(f.message)?.[1]);
  const narrow = findingOf(result, "extreme.long-text", 390);
  assert.equal(narrow?.level, "hint", show(result));
  assert.match(narrow.message, new RegExp(`^With ${LONG}, things break at 390 px: the page scrolls sideways by \\d+ px\\.`));
  const wide = findingOf(result, "extreme.long-text", 1440);
  assert.equal(wide?.level, "hint", show(result));
  assert.match(wide.message, new RegExp(`^With ${LONG}, things break at 1440 px: the page scrolls sideways by \\d+ px\\.`));
  assert.ok(sideways(wide) < sideways(narrow), `${wide.message}\n${narrow.message}`);
  // Growth keeps every label on one row at both widths.
  for (const width of [1440, 390]) assert.equal(findingOf(result, "extreme.growth", width)?.level, "pass", show(result));
});

test("list-clip: many cuts away cards in the clipped box, empty adds the overlap, one passes", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("list-clip.html");
  const r = reportOf(result);
  assert.equal(r.cases.empty.lists, 2, show(result));
  assert.equal(r.cases.one.lists, 2);
  assert.equal(r.cases.many.lists, 2);
  const many = findingOf(result, "extreme.many");
  assert.equal(many?.level, "hint", show(result));
  assert.ok(many.message.startsWith("With 300 items in every list (2 lists), things break at 1440 px: "), many.message);
  assert.ok(/\d+ texts are cut away entirely/.test(many.message), many.message);
  assert.ok(many.evidence.some((e) => /^h3 "Linen shirt \(\d+ copies\)": cut away$/.test(e)), many.evidence.join("\n"));
  const empty = findingOf(result, "extreme.empty");
  assert.equal(empty?.level, "hint", show(result));
  assert.ok(empty.message.startsWith("With every list emptied (2 lists), things break at 1440 px: 1 pair of texts overlaps."), empty.message);
  assert.deepEqual(empty.evidence, ['h2.later "Journal": overlaps "Stories from the studio, every month."', 'p.pull "Stories from the studio, every month.": overlaps "Journal"']);
  const one = findingOf(result, "extreme.one");
  assert.equal(one?.level, "pass", show(result));
  assert.ok(one.message.startsWith("With one item in every list (2 lists), nothing new spills, is cut or overlaps at 1440 px."), one.message);
});

test("clean passes every case at 1440 and 390 px", { skip: noBrowser, timeout: 180000 }, async () => {
  const result = await run("clean.html", [1440, 390]);
  for (const width of [1440, 390]) {
    for (const measure of ["extreme.growth", "extreme.long-text", "extreme.empty", "extreme.one", "extreme.many"]) {
      const f = findingOf(result, measure, width);
      assert.equal(f?.level, "pass", `${measure} at ${width}\n${show(result)}`);
      assert.ok(f.message.includes(`nothing new spills, is cut or overlaps at ${width} px.`), f.message);
    }
  }
});

test("a page with no list gives null for empty, one and many with the no-list note", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("fixed-card.html");
  const r = reportOf(result);
  for (const measure of ["extreme.empty", "extreme.one", "extreme.many"]) assert.equal(findingOf(result, measure), undefined, `${measure}\n${show(result)}`);
  for (const kind of ["empty", "one", "many"]) {
    assert.equal(r.cases[kind].ran, false, kind);
    assert.equal(r.cases[kind].breaks, null, kind);
    assert.equal(r.cases[kind].lists, 0, kind);
  }
  assert.ok(r.notes.includes(NO_LIST), r.notes.join("\n"));
  assert.equal(r.notes.filter((n) => n === SCRIPT_FREE).length, 1);
});

test("already-broken reports nothing for growth", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("already-broken.html");
  const f = findingOf(result, "extreme.growth");
  assert.equal(f?.level, "pass", show(result));
  assert.ok(f.message.startsWith(`With ${GROWTH}, nothing new spills, is cut or overlaps at 1440 px.`), f.message);
  // The base itself scrolls sideways and its decorative headings overlap: neither is repeated by the case.
  const g = reportOf(result).cases.growth.breaks;
  assert.equal(g.overflowX, null);
  assert.deepEqual(g.overlaps, []);
});

test("heavy-item adds fewer than 300 items and says how many", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("heavy-item.html");
  const r = reportOf(result);
  const added = r.cases.many.added;
  assert.ok(added > 0 && added < 300, show(result));
  assert.ok(r.notes.includes(`${added} items were added to ul.items, not 300: one item has 2001 elements.`), r.notes.join("\n"));
  const f = findingOf(result, "extreme.many");
  assert.ok(f, show(result));
  // No per-list count that was not measured : the counts are in the notes.
  assert.equal(r.cases.many.shortLists, 1);
  assert.ok(f.message.startsWith("With up to 300 items in every list (1 list; 1 list got fewer, see notes), "), f.message);
});

test("a clipped list and a heavy list: the many text names the short list and states no false count", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("list-heavy.html");
  const r = reportOf(result);
  assert.equal(r.cases.many.lists, 2, show(result));
  assert.equal(r.cases.many.shortLists, 1);
  // The cards list got its 297 copies; the heavy list got what the clone budget left.
  const heavy = r.cases.many.added - 297;
  assert.ok(heavy > 0 && heavy < 298, show(result));
  assert.ok(r.notes.includes(`${heavy} items were added to ul.items, not 300: one item has 2001 elements.`), r.notes.join("\n"));
  const f = findingOf(result, "extreme.many");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("With up to 300 items in every list (2 lists; 1 list got fewer, see notes), things break at 1440 px: "), f.message);
  assert.ok(!f.message.includes(`With ${r.cases.many.added} items`), f.message);
  assert.ok(f.evidence.some((e) => /^h3 "Linen shirt \(\d+ copies\)": cut away$/.test(e)), f.evidence.join("\n"));
});

test("a tight-leading heading whose inline texts wrap passes growth and long text (one block container is no overlap)", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("tight-heading.html");
  for (const measure of ["extreme.growth", "extreme.long-text"]) {
    const f = findingOf(result, measure);
    assert.equal(f?.level, "pass", `${measure}\n${show(result)}`);
  }
  assert.deepEqual(reportOf(result).cases.growth.breaks.overlaps, []);
});

// Overlap line boxes: each line box is clamped to the computed line-height for the
// overlap reading, so word spans that are their own boxes at tight leading do not overlap.
for (const name of ["split-words.html", "split-words-flex.html"]) {
  test(`${name}: a tight-leading heading of word boxes passes growth and long text`, { skip: noBrowser, timeout: 120000 }, async () => {
    const result = await run(name);
    for (const measure of ["extreme.growth", "extreme.long-text"]) {
      const f = findingOf(result, measure);
      assert.equal(f?.level, "pass", `${measure}\n${show(result)}`);
    }
    for (const kind of ["growth", "long-text"]) assert.deepEqual(reportOf(result).cases[kind].breaks.overlaps, [], kind);
  });
}

// Repeated-sibling list: list items are block-level, so the word or letter spans of
// a heading are never a list and the many case does not run on them.
for (const name of ["split-words.html", "split-letters.html"]) {
  test(`${name}: the spans of a heading are not a list`, { skip: noBrowser, timeout: 120000 }, async () => {
    const result = await run(name);
    const r = reportOf(result);
    for (const kind of ["empty", "one", "many"]) {
      assert.equal(r.cases[kind].ran, false, `${kind}\n${show(result)}`);
      assert.equal(r.cases[kind].lists, 0, kind);
      assert.equal(findingOf(result, `extreme.${kind}`), undefined, kind);
    }
    assert.ok(r.notes.includes(NO_LIST), r.notes.join("\n"));
  });
}

// aria-hidden: a decorative aria-hidden layer is never changed, and is read only for the count of decorative texts at rest (UC1).
test("ghost: an aria-hidden ghost word gives no sideways scroll and no overlap in any case", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("ghost.html");
  const r = reportOf(result);
  for (const kind of ["growth", "long-text"]) {
    const b = r.cases[kind].breaks;
    assert.equal(b.overflowX, null, `${kind}\n${show(result)}`);
    assert.deepEqual(b.overlaps, [], kind);
    assert.equal(findingOf(result, `extreme.${kind}`)?.level, "pass", `${kind}\n${show(result)}`);
  }
  for (const kind of ["empty", "one", "many"]) assert.equal(r.cases[kind].ran, false, kind);
});

test("a case past its cap is a note and the other cases keep their readings", { skip: noBrowser, timeout: 120000 }, async () => {
  const page = await openTarget(await sharedBrowser(), fixture("list-clip.html"), 1440);
  try {
    const { ctx, counts } = ctxFor(fixture("list-clip.html"), 1440, { caseCapMs: { many: 1 } });
    const r = await measureExtreme(page, ctx);
    assert.equal(r.cases.many.breaks, null, JSON.stringify(r));
    const note = r.notes.find((n) => n.startsWith("The 300 items in every list (2 lists) case failed: "));
    assert.ok(note, r.notes.join("\n"));
    assert.ok(note.endsWith(`; ${nameOf("extreme.many")} was not checked.`), note);
    for (const kind of ["growth", "long-text", "empty", "one"]) assert.ok(r.cases[kind].ran && r.cases[kind].breaks, kind);
    assert.equal(r.cases.empty.breaks.overlaps.length, 1);
    await settled(counts);
    assert.equal(counts.closed, counts.opened);
  } finally {
    await page.context().close();
  }
});

test("the shared page is never touched", { skip: noBrowser, timeout: 120000 }, async () => {
  const page = await openTarget(await sharedBrowser(), fixture("list-clip.html"), 1440);
  try {
    const before = await page.evaluate(() => ({ y: window.scrollY, html: document.documentElement.outerHTML.length, tagged: document.querySelectorAll("[data-lazuli-x]").length }));
    const { ctx } = ctxFor(fixture("list-clip.html"), 1440);
    const r = await measureExtreme(page, ctx);
    assert.ok(r.cases.many.ran);
    const after = await page.evaluate(() => ({ y: window.scrollY, html: document.documentElement.outerHTML.length, tagged: document.querySelectorAll("[data-lazuli-x]").length }));
    assert.deepEqual(after, before);
    assert.equal(after.y, 0);
    assert.equal(after.tagged, 0);
  } finally {
    await page.context().close();
  }
});

test("contexts opened equal contexts closed", { skip: noBrowser, timeout: 120000 }, async () => {
  const page = await openTarget(await sharedBrowser(), fixture("list-clip.html"), 1440);
  try {
    const { ctx, counts } = ctxFor(fixture("list-clip.html"), 1440);
    await measureExtreme(page, ctx);
    await settled(counts);
    assert.equal(counts.opened, 2, "one source open and one guarded context");
    assert.equal(counts.closed, counts.opened);
    // A width past its cap closes what it opened and names the cases left.
    const capped = ctxFor(fixture("list-clip.html"), 1440, { widthCapMs: 1 });
    const r = await measureExtreme(page, capped.ctx);
    const note = r.notes.find((n) => n.startsWith("Extreme content stopped at 1440 px after "));
    assert.ok(note, r.notes.join("\n"));
    assert.ok(note.endsWith(" were not checked."), note);
    for (const measure of ["extreme.growth", "extreme.long-text", "extreme.empty", "extreme.one", "extreme.many"]) assert.ok(note.includes(nameOf(measure)), note);
    for (const kind of ["growth", "long-text", "empty", "one", "many"]) assert.equal(r.cases[kind].breaks, null, kind);
    await settled(capped.counts);
    assert.equal(capped.counts.closed, capped.counts.opened);
  } finally {
    await page.context().close();
  }
});

test("a non-local target runs every case with no click and no request but style, font and image", { skip: noBrowser, timeout: 120000 }, async () => {
  const target = "http://extreme.example/fixed-card.html";
  const log = [];
  const page = await openTarget(await sharedBrowser(), fixture("fixed-card.html"), 1440);
  try {
    const { ctx, counts } = ctxFor(target, 1440, { route: fixtureRoute(log) });
    const r = await measureExtreme(page, ctx);
    for (const kind of ["growth", "long-text"]) assert.ok(r.cases[kind].ran && r.cases[kind].breaks, `${kind}: ${JSON.stringify(r)}`);
    assert.ok(r.cases["long-text"].breaks.lost.length === 1, JSON.stringify(r.cases["long-text"]));
    for (const type of ["script", "xhr", "fetch", "document"]) assert.equal(r.requests.byType[type], undefined, type);
    assert.equal(r.requests.sent, 0);
    // The test route sees the source open's document and nothing from a case page: their documents are
    // served from the snapshot and nothing else leaves but GET for styles, fonts and images.
    const docs = log.filter((l) => l.type === "document");
    assert.equal(docs.length, 1, JSON.stringify(log));
    assert.ok(log.every((l) => l.method === "GET" && ["document", "stylesheet", "font", "image"].includes(l.type)), JSON.stringify(log));
    assert.ok(log.every((l) => new URL(l.url).hostname === "extreme.example"), JSON.stringify(log));
    await settled(counts);
    assert.equal(counts.closed, counts.opened);
  } finally {
    await page.context().close();
  }
});

test("two runs give the same cases", { skip: noBrowser, timeout: 120000 }, async () => {
  const page = await openTarget(await sharedBrowser(), fixture("fixed-card.html"), 1440);
  try {
    const a = await measureExtreme(page, ctxFor(fixture("fixed-card.html"), 1440).ctx);
    const b = await measureExtreme(page, ctxFor(fixture("fixed-card.html"), 1440).ctx);
    assert.deepEqual(a.cases, b.cases);
    assert.ok(a.cases["long-text"].breaks);
  } finally {
    await page.context().close();
  }
});

test("scroll-rows: grown rows run past the foot of their scroll box, where they are not painted, and overlap nothing", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("scroll-rows.html");
  // Grown, each row wraps to two lines and the last runs on under the box's foot, inside its scrolling area:
  // the part past the foot is not painted, so it cannot overlap the link under the box.
  assert.deepEqual(reportOf(result).cases.growth.breaks.overlaps, [], show(result));
  assert.equal(findingOf(result, "extreme.growth")?.level, "pass", show(result));
});

test("hidden-rows: grown rows run past the foot of their hidden box, where they are cut, and overlap nothing", { skip: noBrowser, timeout: 120000 }, async () => {
  const result = await run("hidden-rows.html");
  // The same rows in a box that hides its overflow: the part of the last row past the foot is not painted, so it
  // overlaps nothing, and it cannot be scrolled to, so the row reads as cut.
  const breaks = reportOf(result).cases.growth.breaks;
  assert.deepEqual(breaks.overlaps, [], show(result));
  assert.ok(breaks.cut.some((t) => t.selector === "li.row" && t.text.startsWith("Market hall") && t.cut === "cut"), show(result));
  assert.equal(findingOf(result, "extreme.growth")?.level, "hint", show(result));
});
