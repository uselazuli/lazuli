import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { isUnreadNote, measureRhythm } from "../src/measure/rhythm.mjs";
import { rhythmEvaluators } from "../src/report/evaluators/rhythm.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

// Stub thresholds (not kit data) chosen to sit between the fixtures' built values.
const stubs = parse(await fs.readFile(new URL("../scripts/stub-rules/rhythm.yaml", import.meta.url), "utf8"));
const stub = (id) => stubs.find((r) => r.measure === id);
const NO_SCROLL = "The page does not scroll; rhythm was read on one viewport.";
const FIXED = "Content sits in a fixed container and was not measured.";

let browser;
before(async () => {
  if (noBrowser) return;
  browser = await sharedBrowser();
});

async function measure(name, ctx, width = 1400) {
  const file = fileURLToPath(new URL(`./fixtures/pages/${name}`, import.meta.url));
  const page = await openTarget(browser, file, width);
  try {
    return await measureRhythm(page, ctx);
  } finally {
    await page.context().close();
  }
}

const goal = (piece, map) => ({ piece, target: null, understand: "", feel: "", do: "", rhythm: map });
const level = (id, r) => rhythmEvaluators[id](stub(id), { width: 1400, rhythm: r })?.level ?? null;
const finding = (id, r) => rhythmEvaluators[id](stub(id), { width: 1400, rhythm: r });

test("rhythm-sequence: five sections at their built heights, climax on the third", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html");
  assert.equal(r.sections.length, 5, JSON.stringify(r.sections));
  const built = [1, 0.5, 1.5, 1, 0.6];
  r.sections.forEach((s, i) => assert.ok(Math.abs(s.heightVh - built[i]) <= 0.01, `${i}: ${s.heightVh}`));
  assert.equal(r.climax.index, 2);
  assert.equal(r.sections[2].scale, 10);
  assert.equal(r.steps.length, Math.ceil(r.measuredPx / r.viewportPx));
  // Built density order (see the fixture comment): fourth < first < third < fifth < second.
  const d = r.sections.map((s) => s.density);
  assert.ok(d[3] < d[0] && d[0] < d[2] && d[2] < d[4] && d[4] < d[1], JSON.stringify(d));
  assert.equal(r.declared, null);
  assert.equal(r.hasGoal, false);
  assert.equal(level("rhythm.map", r), null);
  assert.equal(level("rhythm.climax", r), null);
  assert.equal(level("rhythm.pace", r), "pass");
});

test("rhythm-sequence: a map that matches passes; a climax declared first hints", { skip: noBrowser }, async () => {
  const goals = [goal("Home", ["breathe", "accelerate", "climax", "breathe", "steady"])];
  const copy = structuredClone(goals);
  const r = await measure("rhythm-sequence.html", { goals });
  assert.deepEqual(goals, copy, "ctx.goals is read-only");
  assert.deepEqual(r.declared, { piece: "Home", beats: ["breathe", "accelerate", "climax", "breathe", "steady"] });
  assert.equal(r.hasGoal, true);
  assert.equal(level("rhythm.map", r), "pass");
  assert.equal(level("rhythm.climax", r), "pass");

  const early = await measure("rhythm-sequence.html", { goals: [goal("Home", ["climax", "breathe", "breathe", "breathe", "steady"])] });
  const f = finding("rhythm.climax", early);
  assert.equal(f.level, "hint");
  assert.ok(f.message.includes("10%") && f.message.includes("35%"), f.message);
});

test("rhythm-sequence: a map of 3 beats names both counts; the climax still runs", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html", { goals: [goal("Home", ["breathe", "climax", "steady"])] });
  const f = finding("rhythm.map", r);
  assert.equal(f.level, "hint");
  assert.equal(f.message, "The map declares 3 beats and the page has 5 sections.");
  assert.equal(f.evidence.length, 5);
  assert.match(f.evidence[2], /^section\.s3: 1\.5 viewports, density [0-9.]+, scale 10$/);
  // Counts differ, so the climax is read by position: the middle beat at 50%, the headline at 35%, within 0.2.
  const c = finding("rhythm.climax", r);
  assert.equal(c.level, "pass", c.message);
  assert.ok(c.message.includes("35%") && c.message.includes("50%"), c.message);
});

test("two goals with different maps: the first is used and a note names both", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html", {
    goals: [goal("Home", ["breathe", "accelerate", "climax", "breathe", "steady"]), goal("Landing", ["climax", "steady"])],
  });
  assert.equal(r.declared.piece, "Home");
  assert.ok(r.notes.includes("Goals Home and Landing declare different rhythm maps for this page; Home was used."), JSON.stringify(r.notes));
});

test("a goal without a map: rhythm.map asks for one", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html", { goals: [goal("Home", null)] });
  const f = finding("rhythm.map", r);
  assert.equal(f.level, "hint");
  assert.equal(f.message, "No rhythm map is declared for this page. Add a Rhythm line under its goal in LAZULI.md.");
});

const optGoal = (piece, map) => ({ ...goal(piece, map), target: "pieces/*.html" });
const OPT_NOTE = "The goals of this page cover a folder of options (Home options) and none has a Rhythm line, so the rhythm map was not compared; give the chosen page its own goal with a Rhythm line.";

test("UR5 gives no finding and notes it on a file covered only by an options goal with no Rhythm", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html", { goals: [optGoal("Home options", null)], options: true });
  assert.equal(r.optionsOnly, true);
  assert.ok(r.notes.includes(OPT_NOTE), JSON.stringify(r.notes));
  assert.equal(finding("rhythm.map", r), null);
});

test("UR5 compares the map of an options goal that has a Rhythm line", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html", { goals: [optGoal("Home options", ["breathe", "accelerate", "climax", "breathe", "steady"])], options: true });
  assert.equal(r.optionsOnly, false);
  assert.ok(!r.notes.includes(OPT_NOTE));
  assert.notEqual(finding("rhythm.map", r), null);
});

test("UR5 still hints for a page goal with no Rhythm", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html", { goals: [goal("Home", null)] });
  assert.equal(r.optionsOnly, false);
  assert.equal(finding("rhythm.map", r).level, "hint");
});

test("rhythm-flat: four equal sections give a pace hint", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-flat.html");
  assert.equal(r.sections.length, 4);
  assert.equal(level("rhythm.pace", r), "hint");
});

test("rhythm-divs: four sections under div wrappers, the sticky header in no section and no step", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-divs.html");
  assert.deepEqual(r.sections.map((s) => s.selector), ["div.block", "div.block", "div.block", "div.block"]);
  assert.equal(r.steps.length, Math.ceil(r.measuredPx / r.viewportPx));
  assert.equal(r.steps.at(-1).density, 0);
  // Counted, the header's 64 px image alone would cover 64/900 of the first step.
  assert.ok(r.steps[0].density < 64 / 900, JSON.stringify(r.steps[0]));
});

test("rhythm-sticky-column: a sticky column beside the answers is a part of its band, not seven sections", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sticky-column.html");
  // The index column shares its rows with the answers: the two columns are one beat, the grid that holds them.
  assert.deepEqual(r.sections.map((s) => s.selector), ["div.grid"], JSON.stringify(r.sections));
});

test("rhythm-climax-top: the climax is placed where the largest type sits, not at the middle of the band that holds it", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-climax-top.html", { goals: [goal("Long", ["climax", "steady", "steady"])] });
  assert.equal(r.climax.index, 0);
  // The headline's middle: 80 px down a page 500 viewports tall, about 2%; the band's middle would be 40%.
  assert.ok(r.climax.position < 0.1, JSON.stringify(r.climax));
  assert.equal(r.climax.selector, "h1");
  const f = finding("rhythm.climax", r);
  assert.equal(f.level, "pass", f.message);
  assert.ok(f.evidence.some((e) => e.includes("h1")), JSON.stringify(f.evidence));
});

test("rhythm-columns: two columns side by side share their rows and read as one beat", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-columns.html");
  assert.deepEqual(r.sections.map((s) => s.selector), ["header.head", "div.pictures + div.buy"], JSON.stringify(r.sections));
  // The beat spans both columns: from the top of the pair to the bottom of the taller one.
  assert.ok(Math.abs(r.sections[1].heightVh - 1.5) <= 0.01, JSON.stringify(r.sections[1]));
});

// A map by width: one beat above 1024 px, the stacked two at 1024 and below (the fixture stacks at 64rem).
const byWidth = (piece, plain, upTo) => ({ ...goal(piece, plain), rhythmByWidth: [{ upTo: 1024, beats: upTo }] });

test("rhythm-stacks: a band one beat at 1440 and two at 768 follows a map with a Rhythm up to line at both widths", { skip: noBrowser }, async () => {
  const goals = [byWidth("Home", ["climax"], ["climax", "steady"])];
  for (const width of [1440, 768]) {
    const r = await measure("rhythm-stacks.html", { goals, width }, width);
    assert.equal(r.sections.length, width === 1440 ? 1 : 2, JSON.stringify(r.sections));
    assert.deepEqual(r.declared, width === 1440 ? { piece: "Home", beats: ["climax"] } : { piece: "Home", beats: ["climax", "steady"], upTo: 1024 });
    assert.equal(finding("rhythm.map", r).level, "pass", finding("rhythm.map", r).message);
    assert.equal(finding("rhythm.climax", r).level, "pass", finding("rhythm.climax", r).message);
  }
  // The width comes from the page when ctx has none.
  const fromPage = await measure("rhythm-stacks.html", { goals }, 768);
  assert.equal(fromPage.declared.upTo, 1024);
  // With the plain line alone, the stacked page at 768 has two sections for the map's one.
  const plain = await measure("rhythm-stacks.html", { goals: [goal("Home", ["climax"])], width: 768 }, 768);
  assert.equal(finding("rhythm.map", plain).message, "The map declares 1 beats and the page has 2 sections.");
});

test("rhythm-stacks: the climax and the map findings name the Rhythm up to line they read", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-stacks.html", { goals: [byWidth("Home", ["climax"], ["steady", "climax"])], width: 768 }, 768);
  const c = finding("rhythm.climax", r);
  assert.equal(c.level, "hint");
  assert.equal(c.message, "The map (Rhythm up to 1024) puts the climax in beat 2 of 2 (75% of the page), but the largest type sits in beat 1 (div.lead), at " + c.message.split(", at ")[1]);
  assert.equal(c.evidence[0], "map (Rhythm up to 1024): climax is beat 2 of 2, at 75% of the page");
  assert.equal(finding("rhythm.map", r).message, "The sections follow the rhythm map of Home (Rhythm up to 1024).");
  const short = await measure("rhythm-stacks.html", { goals: [byWidth("Home", ["climax"], ["climax"])], width: 768 }, 768);
  assert.equal(finding("rhythm.map", short).message, "The map (Rhythm up to 1024) declares 1 beats and the page has 2 sections.");
});

test("rhythm-stacks: goals whose maps differ only below a width are noted only at that width", { skip: noBrowser }, async () => {
  const goals = [byWidth("Home", ["climax"], ["climax", "steady"]), byWidth("Landing", ["climax"], ["steady", "climax"])];
  const wide = await measure("rhythm-stacks.html", { goals, width: 1440 }, 1440);
  assert.ok(!wide.notes.some((n) => n.startsWith("Goals Home and Landing")), JSON.stringify(wide.notes));
  const narrow = await measure("rhythm-stacks.html", { goals, width: 768 }, 768);
  assert.ok(narrow.notes.includes("Goals Home and Landing declare different rhythm maps for this page; Home was used."), JSON.stringify(narrow.notes));
});

test("rhythm-stacks: a goal with only Rhythm up to lines has no map above them, and a note says where they stop", { skip: noBrowser }, async () => {
  const goals = [byWidth("Home", null, ["climax", "steady"])];
  const r = await measure("rhythm-stacks.html", { goals, width: 1440 }, 1440);
  assert.equal(r.declared, null);
  assert.ok(r.notes.includes("The Rhythm up to lines of Home stop at 1024 px and it has no plain Rhythm line, so no map was read at 1440 px."), JSON.stringify(r.notes));
  assert.equal(finding("rhythm.map", r).message, "No rhythm map is declared for this page. Add a Rhythm line under its goal in LAZULI.md.");
});

test("rhythm-abs-header: a header set absolute over the hero is no beat, as a fixed one is not", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-abs-header.html");
  // Out of the flow, the header is never grouped with the hero, nor read as a band of its own.
  assert.deepEqual(r.sections.map((s) => s.selector), ["section.hero","section.next"], JSON.stringify(r.sections));
});

test("rhythm-abs-decoration: a decoration set absolute over the whole page merges no bands", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-abs-decoration.html");
  // The bands stay two beats; the decoration, out of the flow, is no beat.
  assert.deepEqual(r.sections.map((s) => s.selector), ["section.one","section.two"], JSON.stringify(r.sections));
});

test("rhythm-abs-canvas: a canvas set absolute behind the page is no beat, so the descent reaches the bands", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-abs-canvas.html");
  assert.deepEqual(r.sections.map((s) => s.selector), ["section.b","section.b","section.b"], JSON.stringify(r.sections));
});

test("rhythm-deep-main: a main held by a wrapper beside a nav, its bands in a container, gives its bands as the beats", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-deep-main.html");
  assert.deepEqual(r.sections.map((s) => s.selector), ["section.b","section.b","section.b"], JSON.stringify(r.sections));
});

test("rhythm-overlap-card: a band pulled up over the one above is not side by side with it", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-overlap-card.html");
  // The two overlap across the page as well as down it, so they are two beats.
  assert.deepEqual(r.sections.map((s) => s.selector), ["section.one","section.card","section.three"], JSON.stringify(r.sections));
});

test("rhythm-wrap-nav-main: a main beside a nav gives its own bands as the beats", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-wrap-nav-main.html");
  // The nav and the main share their rows; the main is the tallest, so its bands replace the pair.
  assert.deepEqual(r.sections.map((s) => s.selector), ["section.b","section.b","section.b"], JSON.stringify(r.sections));
});

test("rhythm-main-aside: a main beside an aside gives its bands between the header and the footer", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-main-aside.html");
  // The main and the aside share their rows; the main's bands replace the pair.
  assert.deepEqual(r.sections.map((s) => s.selector), ["header.top","section.b","section.b","section.b","footer.foot"], JSON.stringify(r.sections));
});

test("rhythm-contents: the children of a wrapper set to display contents are read in its place", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-contents.html");
  // The wrapper draws no box; the title runs across, the pictures and the buying column share their rows.
  assert.deepEqual(r.sections.map((s) => s.selector), ["h2.title","div.pics + div.buy"], JSON.stringify(r.sections));
});

test("app shell: one synthetic body section, two notes, no pace finding, no throw", { skip: noBrowser }, async () => {
  const r = await measure("type-app-shell.html", { goals: [goal("App", null)] }, 1000);
  assert.equal(r.sections.length, 1);
  assert.deepEqual(r.sections[0], { selector: "body", top: 0, height: r.pageHeightPx, heightVh: r.sections[0].heightVh, density: 0, densityStep: Math.round((8 / r.pageHeightPx) * 1e4) / 1e4, scale: null });
  assert.ok(r.notes.includes(NO_SCROLL), JSON.stringify(r.notes));
  assert.ok(r.notes.includes(FIXED), JSON.stringify(r.notes));
  assert.equal(r.climax, null);
  assert.equal(level("rhythm.pace", r), null);
  assert.equal(level("rhythm.map", r), null, "no map hint on a page that does not scroll");
  assert.equal(level("rhythm.climax", r), null);
});

test("a page taller than 10000 px is read to the end, with no cap note", { skip: noBrowser }, async () => {
  const r = await measure("very-tall.html");
  assert.ok(r.pageHeightPx > 10000, String(r.pageHeightPx));
  assert.equal(r.measuredPx, r.pageHeightPx);
  assert.equal(r.steps.length, Math.ceil(r.measuredPx / r.viewportPx));
  assert.ok(!r.notes.some((n) => n.includes("rhythm was read on the first")), JSON.stringify(r.notes));
});

test("a page that does not scroll but has text: a climax is read, rhythm.climax gives no finding", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-short.html", { goals: [goal("Post", ["climax", "steady"])] });
  assert.ok(r.notes.includes(NO_SCROLL), JSON.stringify(r.notes));
  assert.deepEqual(r.sections.map((s) => s.selector), ["body"]);
  assert.equal(r.sections[0].scale, 3);
  assert.notEqual(r.climax, null);
  assert.equal(level("rhythm.climax", r), null);
  assert.equal(level("rhythm.map", r), null);
});

test("sections below 10000 px are read: no unread note, the map and the climax are compared", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-tall.html", { goals: [goal("Long", ["breathe", "breathe", "breathe", "breathe", "breathe", "climax", "steady", "steady", "steady", "steady", "steady", "steady"])] });
  assert.equal(r.pageHeightPx, 12000);
  assert.equal(r.measuredPx, 12000);
  assert.equal(r.sections.length, 12);
  assert.ok(!r.notes.some(isUnreadNote), JSON.stringify(r.notes));
  assert.notEqual(r.climax, null);
  assert.notEqual(level("rhythm.map", r), null);
  assert.notEqual(level("rhythm.climax", r), null);
});

test("rhythm reads every section of a tall page", { skip: noBrowser }, async () => {
  const r = await measure("tall.html", {}, 390);
  assert.equal(r.pageHeightPx, 25000);
  assert.equal(r.measuredPx, 25000);
  assert.equal(r.sections.length, 10);
  assert.equal(r.sections[9].top, 23000);
  assert.ok(!r.notes.some((n) => n.includes("rhythm was read on the first")), JSON.stringify(r.notes));
  assert.ok(!r.notes.some(isUnreadNote), JSON.stringify(r.notes));
});

test("the measurer gives the same report twice", { skip: noBrowser }, async () => {
  assert.deepEqual(await measure("rhythm-sequence.html"), await measure("rhythm-sequence.html"));
});

// ---- evaluator unit tests ----
const rule = (id, threshold) => ({ id: "U1", name: "Stub", area: "ui", measure: id, origin: "hypothesis", status: "hypothesis", threshold });
const sec = (i, heightVh, density, scale) => ({ selector: `section.s${i}`, top: i * 900, height: heightVh * 900, heightVh, density, scale });
const report = (over) => ({
  width: 1000,
  rhythm: {
    viewportPx: 900, pageHeightPx: 3600, measuredPx: 3600,
    sections: [sec(0, 1, 0.1, 2), sec(1, 1, 0.1, 1), sec(2, 1, 0.1, 1), sec(3, 1, 0.1, 1)],
    steps: [], climax: { index: 0, position: 0.125 }, declared: null, hasGoal: false, notes: [],
    ...over,
  },
});
const pace = { minSections: 3, minHeightRatio: 1.5, minDensityRatio: 1.5 };

test("evaluator: pace is null without a threshold or below minSections", () => {
  assert.equal(rhythmEvaluators["rhythm.pace"](rule("rhythm.pace"), report({})), null);
  assert.equal(rhythmEvaluators["rhythm.pace"](rule("rhythm.pace", pace), report({ sections: [sec(0, 1, 0.1, 1), sec(1, 3, 0.5, 1)] })), null);
});

test("evaluator: pace hints only when heights and densities both stay close; a sparsest density of 0 counts as above", () => {
  const f = (sections) => rhythmEvaluators["rhythm.pace"](rule("rhythm.pace", pace), report({ sections })).level;
  assert.equal(f([sec(0, 1, 0.1, 1), sec(1, 1, 0.1, 1), sec(2, 1, 0.1, 1)]), "hint");
  assert.equal(f([sec(0, 1, 0.1, 1), sec(1, 2, 0.1, 1), sec(2, 1, 0.1, 1)]), "pass");
  assert.equal(f([sec(0, 1, 0.1, 1), sec(1, 1, 0.3, 1), sec(2, 1, 0.1, 1)]), "pass");
  assert.equal(f([sec(0, 1, 0, 1), sec(1, 1, 0.1, 1), sec(2, 1, 0.1, 1)]), "pass");
  assert.equal(f([sec(0, 1, 0, 1), sec(1, 1, 0, 1), sec(2, 1, 0, 1)]), "pass");
});

test("evaluator: pace decides a sparsest density of 0 on the raw densities, not on the rounded ones", () => {
  const f = (densityRaw) => rhythmEvaluators["rhythm.pace"](rule("rhythm.pace", pace), report({ sections: [sec(0, 1, 0, 1), sec(1, 1, 0, 1), sec(2, 1, 0, 1)], densityRaw })).level;
  // Each rounds to 0, but none is 0: the densities stay close, so the pace is one beat.
  assert.equal(f([0.0004, 0.0004, 0.0004]), "hint");
  // A raw 0 still counts as above the cutoff.
  assert.equal(f([0, 0.0004, 0.0004]), "pass");
});

test("the rhythm report carries the raw density of each section for the pace check", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html");
  assert.equal(r.densityRaw.length, r.sections.length);
  r.sections.forEach((s, i) => assert.equal(Math.round(r.densityRaw[i] * 1000) / 1000, s.density, s.selector));
});

test("evaluator: map is null with no map and no goal, and on a page that does not scroll", () => {
  const m = rhythmEvaluators["rhythm.map"];
  assert.equal(m(rule("rhythm.map"), report({})), null);
  assert.equal(m(rule("rhythm.map"), report({ hasGoal: true, notes: [NO_SCROLL] })), null);
  assert.equal(m(rule("rhythm.map"), report({ hasGoal: true })).level, "hint");
  assert.equal(m(rule("rhythm.map"), report({ hasGoal: true, optionsOnly: true })), null);
});

test("evaluator: map and climax are null when sections below the cap were not read; climax is null on a page that does not scroll", () => {
  const declared = { piece: "Home", beats: ["climax", "steady", "steady", "steady"] };
  const capped = "The page is taller than 10000 px; 3 sections below it were not read, so the rhythm was not compared with the map.";
  assert.equal(rhythmEvaluators["rhythm.map"](rule("rhythm.map"), report({ declared, hasGoal: true, notes: [capped] })), null);
  assert.equal(rhythmEvaluators["rhythm.climax"](rule("rhythm.climax", { maxShift: 0.2 }), report({ declared, hasGoal: true, notes: [capped] })), null);
  assert.equal(rhythmEvaluators["rhythm.climax"](rule("rhythm.climax", { maxShift: 0.2 }), report({ declared, hasGoal: true, notes: [NO_SCROLL] })), null);
  assert.equal(rhythmEvaluators["rhythm.climax"](rule("rhythm.climax", { maxShift: 0.2 }), report({ declared, hasGoal: true })).level, "pass");
});

test("evaluator: map evidence beyond the display limit ends with a count line", () => {
  const sections = [0, 1, 2, 3, 4, 5, 6].map((i) => sec(i, 1, 0.1, 1));
  const f = rhythmEvaluators["rhythm.map"](rule("rhythm.map"), report({ sections, hasGoal: true, declared: { piece: "Home", beats: ["climax", "steady"] } }));
  assert.equal(f.message, "The map declares 2 beats and the page has 7 sections.");
  assert.equal(f.evidence.length, 6);
  assert.equal(f.evidence[5], "and 2 more");
});

test("evaluator: map hints on a breathe section above the median density and an accelerate one below", () => {
  const sections = [sec(0, 1, 0.5, 1), sec(1, 1, 0.1, 1), sec(2, 1, 0.3, 3), sec(3, 1, 0.2, 1)];
  const f = rhythmEvaluators["rhythm.map"](rule("rhythm.map"), report({ sections, hasGoal: true, declared: { piece: "Home", beats: ["breathe", "accelerate", "climax", "steady"] } }));
  assert.equal(f.level, "hint");
  assert.equal(f.evidence.length, 2);
  assert.ok(f.evidence[0].startsWith("section.s0:") && f.evidence[1].startsWith("section.s1:"), JSON.stringify(f.evidence));
});

test("evaluator: climax is null without a map or a climax, compares by scroll position not index", () => {
  const c = rhythmEvaluators["rhythm.climax"];
  const t = { maxShift: 0.2 };
  assert.equal(c(rule("rhythm.climax", t), report({})), null);
  assert.equal(c(rule("rhythm.climax", t), report({ climax: null, declared: { piece: "Home", beats: ["climax", "steady"] } })), null);
  assert.equal(c(rule("rhythm.climax"), report({ declared: { piece: "Home", beats: ["climax", "steady"] } })), null);
  // Two beats, climax first: declared 25%; measured 12.5% passes, 60% hints.
  assert.equal(c(rule("rhythm.climax", t), report({ declared: { piece: "Home", beats: ["climax", "steady"] } })).level, "pass");
  const f = c(rule("rhythm.climax", t), report({ climax: { index: 2, position: 0.6 }, declared: { piece: "Home", beats: ["climax", "steady"] } }));
  assert.equal(f.level, "hint");
  assert.ok(f.message.includes("25%") && f.message.includes("60%"), f.message);
});

test("evaluator: when the page has as many sections as the map has beats, the climax is where it was declared when the largest type sits in that beat", () => {
  const c = rhythmEvaluators["rhythm.climax"];
  const t = { maxShift: 0.2 };
  const two = [sec(0, 1, 0.1, 3), sec(1, 3, 0.1, 1)];
  // A heading on the top line of the first of two beats: 2% of the page, far from the even split's 25%, and in the beat.
  const top = c(rule("rhythm.climax", t), report({ sections: two, climax: { index: 0, position: 0.02 }, declared: { piece: "Article", beats: ["climax", "steady"] } }));
  assert.equal(top.level, "pass", top.message);
  // The largest type in the second beat when the map names the first: a hint, even 5 points from the even split.
  const wrong = c(rule("rhythm.climax", t), report({ sections: two, climax: { index: 1, position: 0.3 }, declared: { piece: "Article", beats: ["climax", "steady"] } }));
  assert.equal(wrong.level, "hint");
  assert.ok(wrong.message.includes("beat 1 of 2") && wrong.message.includes("beat 2") && wrong.message.includes("30%"), wrong.message);
  // A beat is a section's place on the page, not in the markup: a head written first but placed after the works
  // (top 1100 below a list at top 0) is the second beat, where the map puts the climax.
  const placed = [
    { ...sec(0, 0.2, 0.1, 3), top: 1100 },
    { ...sec(1, 1.2, 0.1, 1), top: 0 },
  ];
  const last = c(rule("rhythm.climax", t), report({ sections: placed, climax: { index: 0, position: 0.87 }, declared: { piece: "Gallery", beats: ["steady", "climax"] } }));
  assert.equal(last.level, "pass", last.message);
});

const beats5 = { piece: "Home", beats: ["breathe", "steady", "steady", "steady", "steady"] };
const step = (s, densityStep) => ({ ...s, densityStep });

test("UR5 is silent when breathe is above the median by less than one cell row", () => {
  // 0.314 against a median of 0.313, on sections 1000 px tall: one cell row is 8 / 1000 = 0.008.
  const sections = [0.314, 0.313, 0.313, 0.2, 0.4].map((d, i) => step(sec(i, 1, d, 1), 0.008));
  const f = rhythmEvaluators["rhythm.map"](rule("rhythm.map"), report({ sections, hasGoal: true, declared: beats5 }));
  assert.equal(f.level, "pass");
});

test("UR5 still hints a breathe section clearly above the median", () => {
  const sections = [0.5, 0.313, 0.313, 0.2, 0.4].map((d, i) => step(sec(i, 1, d, 1), 0.008));
  const f = rhythmEvaluators["rhythm.map"](rule("rhythm.map"), report({ sections, hasGoal: true, declared: beats5 }));
  assert.equal(f.level, "hint");
  assert.deepEqual(f.evidence, ["section.s0: the map says breathe and its density 0.5 is above the median 0.313"]);
});

test("each rhythm section carries densityStep, one cell row of its measured height", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html");
  for (const s of r.sections) {
    assert.ok(s.densityStep > 0, JSON.stringify(s));
    assert.ok(Math.abs(s.densityStep - 8 / s.height) < 0.0001, JSON.stringify(s));
  }
});

test("UR5 still hints when a page goal and an options goal both lack a Rhythm line, and adds no options note", { skip: noBrowser }, async () => {
  const r = await measure("rhythm-sequence.html", { goals: [goal("Home", null), optGoal("Home options", null)], options: true });
  assert.equal(r.optionsOnly, false);
  assert.ok(!r.notes.includes(OPT_NOTE), JSON.stringify(r.notes));
  assert.equal(finding("rhythm.map", r).level, "hint");
});
