import "./helpers/home.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { openTarget } from "../src/browser.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { measureMotion } from "../src/measure/motion.mjs";
import { motionEvaluators } from "../src/report/evaluators/motion.mjs";
import { FRAME_SCALE, LOAD_WINDOW_MS, MOTION_CAP_MS, STEP_WINDOW_MS, TIMING_TOLERANCE_MS } from "../src/measure/timeline.mjs";
import { VIEWPORT_HEIGHT } from "../src/browser.mjs";
import { noBrowser, sharedBrowser } from "./helpers/browser.mjs";

const fixture = (name) => fileURLToPath(new URL(`./fixtures/motion/${name}`, import.meta.url));
const stubFile = fileURLToPath(new URL("../scripts/stub-rules/motion.yaml", import.meta.url));
const kitArea = fileURLToPath(new URL("../rules/motion", import.meta.url));
// Under 900 px, so the viewport's larger side is its height (900) and a 200 px jump of the whole screen
// scores about 0.22 (the layout shift distance fraction divides by the larger side).
const WIDTH = 800;

// The stub rules as a loadable area: the measures, origins, statuses and thresholds come from the stub
// file as written; ids, required text and the hypothesis row are filled in so loadKit accepts them.
const stubs = parse(await fs.readFile(stubFile, "utf8"));
const rules = stubs.map((r, i) => ({
  id: `SM${i + 1}`,
  name: r.name,
  area: "motion",
  moment: "review",
  skill: "lazuli-motion-micro-and-transitions",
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
  ...(r.status ? { status: r.status, hypothesis: "H1" } : {}),
  ...(r.threshold ? { threshold: r.threshold } : {}),
}));
const ruleFor = (measure) => rules.find((r) => r.measure === measure);

let rulesDir;
let workDir;
let previous;
before(async () => {
  workDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-motion-work-"));
  rulesDir = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-motion-rules-"));
  await fs.mkdir(path.join(rulesDir, "motion"));
  const area = (await fs.readFile(path.join(kitArea, "_area.yaml"), "utf8")).replace("prefixes: [MI, MT, MR]", "prefixes: [SM]");
  await fs.writeFile(path.join(rulesDir, "motion", "_area.yaml"), area);
  await fs.copyFile(path.join(kitArea, "HYPOTHESES.md"), path.join(rulesDir, "motion", "HYPOTHESES.md"));
  const { stringify } = await import("yaml");
  await fs.writeFile(path.join(rulesDir, "motion", "stub.yaml"), stringify(rules));
  previous = process.env.LAZULI_RULES_DIR;
  process.env.LAZULI_RULES_DIR = rulesDir;
});
after(async () => {
  if (previous === undefined) delete process.env.LAZULI_RULES_DIR;
  else process.env.LAZULI_RULES_DIR = previous;
  if (rulesDir) await fs.rm(rulesDir, { recursive: true, force: true });
  if (workDir) await fs.rm(workDir, { recursive: true, force: true });
});

// inspect(result, cwd) runs before the working folder is removed (to read what the run wrote).
async function run(name, { widths = [WIDTH], inspect = null } = {}) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-motion-"));
  try {
    const result = await checkDesign({ target: fixture(name), widths, cwd, browser: await sharedBrowser() });
    if (inspect) await inspect(result, cwd);
    return result;
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}
const findingOf = (result, measure) => result.findings.find((f) => f.ruleId === ruleFor(measure).id);
const report = (result) => result.measures[0].motion;
const show = (result) => JSON.stringify({ findings: result.findings, notes: report(result)?.notes, errors: result.measures[0].errors }, null, 1);

test("slow-hover gives the micro-duration and easing hints", { skip: noBrowser }, async () => {
  const result = await run("slow-hover.html");
  const micro = findingOf(result, "motion.micro-duration");
  assert.equal(micro?.level, "hint", show(result));
  // The reverse transition after the pointer leaves counts once.
  assert.ok(micro.message.startsWith("1 microinteraction takes longer than 400 ms."), micro.message);
  assert.ok(micro.evidence.some((e) => e === "button.cta on hover: transform, 900 ms"), micro.evidence.join("\n"));
  const easing = findingOf(result, "motion.easing");
  assert.equal(easing?.level, "hint", show(result));
  assert.ok(easing.message.startsWith("1 moving animation runs at a constant speed (linear)."), easing.message);
});

test("entrances-same gives the sameness hint and entrances-varied passes it", { skip: noBrowser }, async () => {
  const same = findingOf(await run("entrances-same.html"), "motion.sameness");
  assert.equal(same?.level, "hint");
  assert.ok(same.message.startsWith("All 4 entrances are the same animation: opacity and transform over 600 ms, ease-out."), same.message);
  const varied = findingOf(await run("entrances-varied.html"), "motion.sameness");
  assert.equal(varied?.level, "pass");
  assert.equal(varied.message, "The 3 entrances use 3 different animations.");
});

test("stagger-long gives the transition hint naming 2100 ms", { skip: noBrowser }, async () => {
  const result = await run("stagger-long.html");
  const f = findingOf(result, "motion.transition-duration");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("4 transitions or entrances take longer than 1000 ms, delay included."), f.message);
  assert.ok(f.evidence.includes("li#i6 on load: rise, 2100 ms"), f.evidence.join("\n"));
});

test("layout-anim names width", { skip: noBrowser }, async () => {
  const result = await run("layout-anim.html");
  const f = findingOf(result, "motion.properties");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("1 animation changes layout properties, which lays the page out again on every frame."), f.message);
  assert.deepEqual(f.evidence, ["div#bar: width"]);
});

test("reduced-ignored gives 1 of 1 and reduced-respected passes", { skip: noBrowser }, async () => {
  const ignored = await run("reduced-ignored.html");
  const f = findingOf(ignored, "motion.reduced");
  assert.equal(f?.level, "hint", show(ignored));
  assert.ok(f.message.startsWith("1 of 1 moving animation still moves with reduced motion asked for."), f.message);
  assert.deepEqual(report(ignored).exact.reduced, { moving: 1, kept: [{ selector: "div#panel", name: "slide-in", properties: ["opacity", "transform"] }] });
  const respected = findingOf(await run("reduced-respected.html"), "motion.reduced");
  assert.equal(respected?.level, "pass");
  assert.equal(respected.message, "With reduced motion asked for, none of the 1 moving animation still moves.");
});

test("still gives no animation, reduced null with its note and a shift score of 0", { skip: noBrowser }, async () => {
  const result = await run("still.html");
  const r = report(result);
  assert.deepEqual(r.exact.animations, []);
  assert.equal(r.exact.reduced, null);
  assert.ok(r.notes.includes("Nothing moved in the default run, so reduced motion was not compared."), r.notes.join("\n"));
  assert.equal(r.timed.shift.score, 0);
  // Nothing of its kind was read: no vacuous pass.
  for (const id of ["motion.micro-duration", "motion.transition-duration", "motion.easing", "motion.properties", "motion.sameness", "motion.reduced"]) {
    assert.equal(findingOf(result, id), undefined, id);
  }
  assert.equal(findingOf(result, "motion.layout-shift").message, "Layout shift score 0.000, at or under 0.1.");
});

test("long-frame gives the long-frames hint", { skip: noBrowser }, async () => {
  const result = await run("long-frame.html");
  const f = findingOf(result, "motion.long-frames");
  assert.equal(f?.level, "hint", show(result));
  assert.match(f.message, /^\d+ frames? took longer than 100 ms while the page was recorded on this machine\./);
  assert.ok(f.evidence.some((e) => /^load: \d+ ms$/.test(e)), f.evidence.join("\n"));
});

test("shift names the moved element", { skip: noBrowser }, async () => {
  const result = await run("shift.html");
  const f = findingOf(result, "motion.layout-shift");
  assert.equal(f?.level, "hint", show(result));
  assert.match(f.message, /^Content jumped: layout shift score \d\.\d{3}, above 0\.1\./);
  assert.ok(f.evidence.some((e) => /^main#content moved \(\d\.\d{3}\)$/.test(e)), f.evidence.join("\n"));
});

test("clipped notes the animations not read", { skip: noBrowser }, async () => {
  const r = report(await run("clipped.html"));
  assert.deepEqual(r.exact.animations, []);
  assert.ok(r.notes.includes("2 animations ran on elements hidden, clipped or outside the screen; they were not read."), r.notes.join("\n"));
});

test("widths 1440 and 390 record once", { skip: noBrowser }, async () => {
  const result = await run("entrances-same.html", { widths: [1440, 390] });
  assert.equal(result.measures[1].motion, null);
  assert.equal(result.measures[0].motion.width, 1440);
  assert.ok(result.measures[0].motion.notes.includes("Motion was recorded at 1440 px only (the first width of the run)."), result.measures[0].motion.notes.join("\n"));
  assert.ok(result.findings.every((f) => f.width === 1440));
});

test("two runs give the same exact readings", { skip: noBrowser }, async () => {
  const a = report(await run("entrances-same.html")).exact;
  const b = report(await run("entrances-same.html")).exact;
  assert.equal(a.animations.length, 4);
  assert.deepEqual(a, b);
});

// A ctx as check-design builds it, with openPage that fails for the reduced pass (fail: "reduced") or for
// the second default open, the frames pass (fail: "frames").
// cwd: a temporary folder removed after the tests (the frames pass writes its filmstrip there).
function failingCtx(browser, target, { fail = "reduced", cwd = workDir } = {}) {
  const cache = new Map();
  let defaults = 0;
  return {
    width: WIDTH,
    target,
    cwd,
    rules,
    once: (key, fn) => {
      if (!cache.has(key)) cache.set(key, Promise.resolve().then(fn));
      return cache.get(key);
    },
    openPage: async (o = {}) => {
      if (fail === "reduced" && o.still) throw new Error("the reduced page would not open\nsecond line");
      if (!o.still) defaults += 1;
      if (fail === "frames" && !o.still && defaults === 2) throw new Error("the frames page would not open");
      return openTarget(browser, target, o.width ?? WIDTH, { still: o.still, bare: o.bare, prepare: o.prepare });
    },
  };
}

test("a failing reduced pass leaves the default readings and names what was not checked", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const target = fixture("entrances-same.html");
  const page = await openTarget(browser, target, WIDTH);
  try {
    const r = await measureMotion(page, failingCtx(browser, target));
    assert.equal(r.exact.animations.length, 4);
    assert.equal(r.exact.reduced, null);
    assert.ok(r.timed.shift !== null);
    assert.ok(r.notes.includes("The reduced recording failed: the reduced page would not open; Stub reduced motion was not checked."), r.notes.join("\n"));
  } finally {
    await page.context().close();
  }
});

test("contexts opened equal contexts closed", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const before = browser.contexts().length;
  await run("reduced-ignored.html");
  assert.equal(browser.contexts().length, before);
  const target = fixture("entrances-same.html");
  const page = await openTarget(browser, target, WIDTH);
  try {
    await measureMotion(page, failingCtx(browser, target));
  } finally {
    await page.context().close();
  }
  assert.equal(browser.contexts().length, before);
});

// The whole measure has its own cap; a run past it keeps what was read, names what
// was not checked and closes every context it opened.
test("a motion run past its cap ends with its note and closes every context", { skip: noBrowser }, async () => {
  assert.equal(MOTION_CAP_MS, 90000);
  const browser = await sharedBrowser();
  const target = fixture("marquee.html");
  const page = await openTarget(browser, target, WIDTH);
  const before = browser.contexts().length;
  const capMs = 3000;
  let r;
  const started = Date.now();
  try {
    r = await measureMotion(page, failingCtx(browser, target, { fail: null }), { capMs });
  } finally {
    await page.context().close();
  }
  assert.ok(Date.now() - started < capMs + 20000, `${Date.now() - started} ms`);
  const prefix = (which) => `The ${which} did not finish within the ${capMs} ms cap of the whole motion measure; `;
  assert.ok(r.notes.some((n) => n.startsWith(prefix("default recording")) && n.includes("Stub layout shift") && n.endsWith(" were not checked.")), r.notes.join("\n"));
  assert.ok(r.notes.some((n) => n.startsWith(prefix("frames recording")) && n.includes("Stub moving content")), r.notes.join("\n"));
  assert.equal(r.exact.animations, null);
  assert.equal(r.timed.moving, null);
  assert.ok(Number.isFinite(r.elapsedMs));
  assert.equal(browser.contexts().length, before - 1);
});

// Evaluator units on built reports.
const built = (timed, exact = {}) => ({ width: WIDTH, motion: { exact: { animations: [], reduced: null, banding: null, pauseControls: null, ...exact }, timed: { starts: [], longFrames: [], longFrameApi: "long-animation-frame", shift: null, frames: null, settle: null, flashes: null, moving: null, ...timed }, notes: [] } });

test("long frames are judged only outside the tolerance band around the cutoff", () => {
  const rule = ruleFor("motion.long-frames");
  const max = rule.threshold.maxFrameMs;
  const frames = (ms) => [{ startMs: 10, durationMs: ms, step: "load" }];
  const over = motionEvaluators["motion.long-frames"](rule, built({ longFrames: frames(max + TIMING_TOLERANCE_MS + 1) }));
  assert.equal(over.level, "hint");
  assert.ok(over.message.startsWith(`1 frame took longer than ${max} ms while the page was recorded on this machine.`), over.message);
  assert.deepEqual(over.evidence, [`load: ${max + TIMING_TOLERANCE_MS + 1} ms`]);
  const near = built({ longFrames: frames(max + TIMING_TOLERANCE_MS) });
  assert.equal(motionEvaluators["motion.long-frames"](rule, near), null);
  assert.deepEqual(near.motion.notes, [`A frame of ${max + TIMING_TOLERANCE_MS} ms is within the measurement tolerance (${TIMING_TOLERANCE_MS} ms) of the ${max} ms cutoff; long frames were not judged.`]);
  // Evaluated twice, the note is written once.
  motionEvaluators["motion.long-frames"](rule, near);
  assert.equal(near.motion.notes.length, 1);
  const under = motionEvaluators["motion.long-frames"](rule, built({ longFrames: frames(max - TIMING_TOLERANCE_MS) }));
  assert.equal(under.level, "pass");
  assert.equal(under.message, `No frame took longer than ${max} ms while the page was recorded on this machine.`);
  assert.equal(motionEvaluators["motion.long-frames"](rule, built({ longFrameApi: null, longFrames: null })), null);
  assert.equal(motionEvaluators["motion.long-frames"](rule, built({ longFrames: [] })).level, "pass");
});

// Pass B: frames, settle, flashes, moving content, banding and the filmstrip.
const MOVING_FAIL = "Content moves for more than 5 s and the page has no control named pause, stop or hide.";

test("marquee fails moving content naming the ticker", { skip: noBrowser }, async () => {
  const result = await run("marquee.html");
  const f = findingOf(result, "motion.moving");
  assert.equal(f?.level, "fail", show(result));
  assert.ok(f.message.startsWith(MOVING_FAIL), f.message);
  assert.ok(f.evidence.some((e) => /^div#ticker moved from \d+ to \d+ ms$/.test(e)), f.evidence.join("\n"));
  assert.deepEqual(report(result).exact.pauseControls, []);
  // The ticker is left out of settle (moving content judges it) and gives no flash fail.
  const r = report(result);
  // Everything that changed is the ticker, so nothing was compared and settle gives no reading.
  assert.equal(r.timed.settle, null, JSON.stringify(r.timed.settle));
  assert.ok(r.notes.includes("Every area that changed keeps moving; settle was not judged."), r.notes.join("\n"));
  assert.equal(findingOf(result, "motion.settle"), undefined, show(result));
  assert.ok(r.notes.some((n) => /^\d+ areas? that keeps? moving (was|were) left out of settle; (it is|they are) judged by moving content \(WCAG 2\.2\.2\)\.$/.test(n)), r.notes.join("\n"));
  assert.notEqual(findingOf(result, "motion.flashes")?.level, "fail", show(result));
});

test("an in-place strobe of 8 s fails flashes", { skip: noBrowser }, async () => {
  const result = await run("strobe-long.html");
  const f = findingOf(result, "motion.flashes");
  assert.equal(f?.level, "fail", show(result));
  assert.ok(/^Content flashes \d+ times in one second, more than 3\.$/.test(f.message), f.message);
});

test("an auto carousel gives no flash fail", { skip: noBrowser }, async () => {
  const result = await run("carousel.html");
  assert.ok(report(result).timed.flashes, show(result));
  assert.notEqual(findingOf(result, "motion.flashes")?.level, "fail", show(result));
});

test("marquee-pause passes and names \"Pause\"", { skip: noBrowser }, async () => {
  const result = await run("marquee-pause.html");
  const f = findingOf(result, "motion.moving");
  assert.equal(f?.level, "pass", show(result));
  assert.ok(f.message.startsWith('Content moves for more than 5 s and a control named "Pause" was found; whether it pauses that content is for the reviewer.'), f.message);
  assert.deepEqual(report(result).exact.pauseControls, [{ name: "Pause", selector: "button#pause" }]);
});

test("flash fails with more than 3 in a second", { skip: noBrowser }, async () => {
  const result = await run("flash.html");
  const f = findingOf(result, "motion.flashes");
  assert.equal(f?.level, "fail", show(result));
  const n = Number(/^Content flashes (\d+) times in one second, more than 3\.$/.exec(f.message)?.[1]);
  assert.ok(n > 3, f.message);
  assert.ok(/^from -?\d+ ms after load$/.test(f.evidence[0]), f.evidence.join("\n"));
});

const MAY_FLASH = /^Content may flash (\d+) times in one second, more than 3, but it moves at the same time; check the frames by eye\.$/;

test("a flashing panel that also moves gives the check-by-eye hint", { skip: noBrowser }, async () => {
  const result = await run("flash-moving.html");
  const f = findingOf(result, "motion.flashes");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(MAY_FLASH.test(f.message), f.message);
  assert.ok(/^from -?\d+ ms after load$/.test(f.evidence[0]), f.evidence.join("\n"));
  assert.ok(f.evidence.some((e) => e.endsWith("filmstrip.png")), f.evidence.join("\n"));
});

test("a ticker plus an unrelated full-viewport flash still fails", { skip: noBrowser }, async () => {
  const result = await run("ticker-flash.html");
  const f = findingOf(result, "motion.flashes");
  assert.equal(f?.level, "fail", show(result));
  assert.ok(/^Content flashes \d+ times in one second, more than 3\.$/.test(f.message), f.message);
});

test("still passes flashes, moving content and settle", { skip: noBrowser }, async () => {
  const result = await run("still.html");
  for (const id of ["motion.flashes", "motion.moving", "motion.settle"]) assert.equal(findingOf(result, id)?.level, "pass", `${id}\n${show(result)}`);
  assert.ok(/^The screen was still \d+ ms after load\.$/.test(findingOf(result, "motion.settle").message));
  assert.ok(/^Nothing moved for more than 5 s in the first view over the [\d.]+ s recorded after load\.$/.test(findingOf(result, "motion.moving").message));
});

test("still records the full window when the norms are selected and its flashes pass reads the no-two-changed text", { skip: noBrowser }, async () => {
  const result = await run("still.html");
  const r = report(result);
  assert.ok(r.timed.frames.windowMs >= LOAD_WINDOW_MS, String(r.timed.frames.windowMs));
  const f = findingOf(result, "motion.flashes");
  assert.ok(/^No flash in \d+ frames over [\d.]+ s in the first view; the screen never changed in two frames in a row\.$/.test(f.message), f.message);
});

test("late-entrance gives the settle hint", { skip: noBrowser }, async () => {
  const result = await run("late-entrance.html");
  const f = findingOf(result, "motion.settle");
  assert.equal(f?.level, "hint", show(result));
  const ms = Number(/^The screen was still changing (\d+) ms after load\. \(hypothesis /.exec(f.message)?.[1]);
  // Planted far from the cutoff: the entrance starts 2000 ms after load and runs 600 ms.
  assert.ok(ms > 2000, f.message);
});

test("bands names the hard-stop box at 100 px and counts 1 of 2", { skip: noBrowser }, async () => {
  const result = await run("bands.html", { widths: [1000] });
  const f = findingOf(result, "motion.banding");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("1 of 2 gradients show bands wider than 32 px."), f.message);
  assert.deepEqual(f.evidence, ["div#bands: bands up to 100 px, 8 steps, 1 level apart"]);
  // The clip is lossless: one level a band, read exactly.
  assert.deepEqual(report(result).exact.banding.find((g) => g.selector === "div#bands"), { selector: "div#bands", axis: "row", steps: 8, widestBandPx: 100, levelStep: 1 });
});

test("banding readings are equal on two runs", { skip: noBrowser }, async () => {
  const a = report(await run("bands.html", { widths: [1000] })).exact.banding;
  const b = report(await run("bands.html", { widths: [1000] })).exact.banding;
  assert.equal(a.length, 2);
  assert.deepEqual(a, b);
});

test("raf-motion: no animation, the script-motion note, unsettled, and the pass ends by LOAD_WINDOW_MS", { skip: noBrowser }, async () => {
  const result = await run("raf-motion.html");
  const r = report(result);
  assert.deepEqual(r.exact.animations, []);
  assert.ok(r.notes.includes("The screen changed after load with no CSS or Web Animation running: motion driven by script is read from frames only; its durations and curves are not read."), r.notes.join("\n"));
  assert.equal(r.timed.settle.unsettled, true);
  const f = findingOf(result, "motion.settle");
  assert.ok(/^The screen was still changing when the recording ended, \d+ ms after load\. \(hypothesis /.test(f.message), f.message);
  // The load window never outlasts LOAD_WINDOW_MS by more than a poll and a step window.
  assert.ok(r.timed.frames.windowMs >= LOAD_WINDOW_MS && r.timed.frames.windowMs < LOAD_WINDOW_MS + STEP_WINDOW_MS, String(r.timed.frames.windowMs));
});

test("the filmstrip is written under .lazuli/motion", { skip: noBrowser }, async () => {
  let png = null;
  let file = null;
  await run("late-entrance.html", {
    inspect: async (result, cwd) => {
      const r = report(result);
      file = r.written.find((w) => w.endsWith("filmstrip.png"));
      assert.ok(file, JSON.stringify(r.written));
      assert.equal(path.dirname(path.dirname(file)), path.join(cwd, ".lazuli", "motion"));
      assert.ok(r.notes.includes(`Frames for review: ${file}`), r.notes.join("\n"));
      png = await fs.readFile(file);
    },
  });
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test("pass B runs the steps and the filmstrip has a row for the hover of slow-hover", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const target = fixture("slow-hover.html");
  const page = await openTarget(browser, target, WIDTH);
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-motion-"));
  const rows = [];
  try {
    const ctx = failingCtx(browser, target, { fail: null, cwd });
    const r = await measureMotion(page, ctx);
    const file = r.written.find((w) => w.endsWith("filmstrip.png"));
    assert.ok(file, r.notes.join("\n"));
    // The filmstrip height is one row for the load window and one per step whose frames changed.
    const png = await fs.readFile(file);
    rows.push(png.readUInt32BE(20));
    assert.ok(r.steps.some((s) => s.kind === "hover"), JSON.stringify(r.steps));
    assert.ok(r.timed.frames.count > 0);
  } finally {
    await page.context().close();
    await fs.rm(cwd, { recursive: true, force: true });
  }
  // A tile is a frame (FRAME_SCALE of the viewport) under its label: two rows are at least two frames high.
  assert.ok(rows[0] >= 2 * VIEWPORT_HEIGHT * FRAME_SCALE, String(rows[0]));
});

test("a failing frames pass names flashes and moving content as not checked and keeps pass A readings", { skip: noBrowser }, async () => {
  const browser = await sharedBrowser();
  const target = fixture("entrances-same.html");
  const page = await openTarget(browser, target, WIDTH);
  try {
    const r = await measureMotion(page, failingCtx(browser, target, { fail: "frames" }));
    assert.equal(r.exact.animations.length, 4);
    assert.equal(r.timed.frames, null);
    assert.equal(r.timed.flashes, null);
    assert.ok(r.notes.includes("The frames recording failed: the frames page would not open; Stub settle, Stub banding, Stub flashes and Stub moving content were not checked."), r.notes.join("\n"));
  } finally {
    await page.context().close();
  }
});

// Evaluator units on built reports (pass B readings).
const framesOf = (over = {}) => ({ method: "screencast", count: 300, cut: false, changeIntervalMs: 17, windowMs: 7000, ...over });

test("settle is judged only outside the tolerance band around the cutoff", () => {
  const rule = ruleFor("motion.settle");
  const max = rule.threshold.maxSettleMs;
  const at = (ms, unsettled = false) => built({ frames: framesOf(), settle: { lastChangeMs: ms, unsettled } });
  const over = motionEvaluators["motion.settle"](rule, at(max + TIMING_TOLERANCE_MS + 1));
  assert.equal(over.level, "hint");
  assert.ok(over.message.startsWith(`The screen was still changing ${max + TIMING_TOLERANCE_MS + 1} ms after load.`), over.message);
  const near = at(max + TIMING_TOLERANCE_MS);
  assert.equal(motionEvaluators["motion.settle"](rule, near), null);
  assert.deepEqual(near.motion.notes, [`The screen settled ${max + TIMING_TOLERANCE_MS} ms after load, within the measurement tolerance (${TIMING_TOLERANCE_MS} ms) of the ${max} ms cutoff; it was not judged.`]);
  const nearBelow = at(max - TIMING_TOLERANCE_MS + 1);
  assert.equal(motionEvaluators["motion.settle"](rule, nearBelow), null);
  const under = motionEvaluators["motion.settle"](rule, at(max - TIMING_TOLERANCE_MS));
  assert.equal(under.level, "pass");
  assert.equal(under.message, `The screen was still ${max - TIMING_TOLERANCE_MS} ms after load.`);
  const unsettled = motionEvaluators["motion.settle"](rule, at(6990, true));
  assert.ok(unsettled.message.startsWith("The screen was still changing when the recording ended, 7000 ms after load."), unsettled.message);
  assert.equal(motionEvaluators["motion.settle"](rule, built({})), null);
});

test("settle names the areas that keep moving when it left some out", () => {
  const rule = ruleFor("motion.settle");
  const max = rule.threshold.maxSettleMs;
  const at = (ms, ignoredAreas, unsettled = false) => built({ frames: framesOf(), settle: { lastChangeMs: ms, unsettled, ignoredAreas } });
  const pass = motionEvaluators["motion.settle"](rule, at(max - TIMING_TOLERANCE_MS, 3));
  assert.equal(pass.level, "pass");
  assert.equal(pass.message, `The screen was still ${max - TIMING_TOLERANCE_MS} ms after load, outside 3 areas that keep moving.`);
  const one = motionEvaluators["motion.settle"](rule, at(max - TIMING_TOLERANCE_MS, 1));
  assert.equal(one.message, `The screen was still ${max - TIMING_TOLERANCE_MS} ms after load, outside 1 area that keeps moving.`);
  const hint = motionEvaluators["motion.settle"](rule, at(max + TIMING_TOLERANCE_MS + 1, 2));
  assert.ok(hint.message.startsWith(`The screen was still changing ${max + TIMING_TOLERANCE_MS + 1} ms after load, outside 2 areas that keep moving.`), hint.message);
  const open = motionEvaluators["motion.settle"](rule, at(6990, 2, true));
  assert.ok(open.message.startsWith("The screen was still changing when the recording ended, 7000 ms after load, outside 2 areas that keep moving."), open.message);
});

test("long frames at the cutoff plus and minus the tolerance", () => {
  const rule = ruleFor("motion.long-frames");
  const max = rule.threshold.maxFrameMs;
  const frames = (ms) => built({ longFrames: [{ startMs: 10, durationMs: ms, step: "load" }] });
  assert.equal(motionEvaluators["motion.long-frames"](rule, frames(max + TIMING_TOLERANCE_MS + 1)).level, "hint");
  assert.equal(motionEvaluators["motion.long-frames"](rule, frames(max - TIMING_TOLERANCE_MS + 1)), null);
  assert.equal(motionEvaluators["motion.long-frames"](rule, frames(max - TIMING_TOLERANCE_MS)).level, "pass");
});

test("flashes with frames too slow to count are null with the note", () => {
  const rule = ruleFor("motion.flashes");
  const max = rule.threshold.maxFlashes;
  const limit = 1000 / (2 * (max + 1));
  const flashes = { maxPerSecond: 5, at: 100, inPlace: { maxPerSecond: 5, at: 100 } };
  // Slow frames can only undercount: an over-limit count read anyway stands.
  const slowFail = motionEvaluators["motion.flashes"](rule, built({ frames: framesOf({ changeIntervalMs: limit + 1 }), flashes }));
  assert.equal(slowFail.level, "fail");
  assert.equal(slowFail.message, `Content flashes 5 times in one second, more than ${max}.`);
  const slowMoving = motionEvaluators["motion.flashes"](rule, built({ frames: framesOf({ changeIntervalMs: limit + 1 }), flashes: { maxPerSecond: 5, at: 200, inPlace: { maxPerSecond: 2, at: 0 } } }));
  assert.equal(slowMoving.level, "hint");
  assert.equal(slowMoving.message, `Content may flash 5 times in one second, more than ${max}, but it moves at the same time; check the frames by eye.`);
  // At or under the limit, slow frames give no finding and the note.
  const slow = built({ frames: framesOf({ changeIntervalMs: limit + 1 }), flashes: { maxPerSecond: max, at: 0, inPlace: { maxPerSecond: max, at: 0 } } });
  assert.equal(motionEvaluators["motion.flashes"](rule, slow), null);
  assert.deepEqual(slow.motion.notes, [`Frames came every ${Math.round(limit + 1)} ms while the screen changed, too slow to count ${max} flashes in a second; flashes were not checked.`]);
  const fast = motionEvaluators["motion.flashes"](rule, built({ frames: framesOf({ changeIntervalMs: limit }), flashes }));
  assert.equal(fast.level, "fail");
  assert.equal(fast.message, `Content flashes 5 times in one second, more than ${max}.`);
  assert.deepEqual(fast.evidence, ["from 100 ms after load"]);
  const moving = motionEvaluators["motion.flashes"](rule, { ...built({ frames: framesOf(), flashes: { maxPerSecond: 5, at: 200, inPlace: { maxPerSecond: 2, at: 0 } } }), width: WIDTH });
  assert.equal(moving.level, "hint");
  assert.equal(moving.message, `Content may flash 5 times in one second, more than ${max}, but it moves at the same time; check the frames by eye.`);
  assert.deepEqual(moving.evidence, ["from 200 ms after load"]);
  const pass = motionEvaluators["motion.flashes"](rule, built({ frames: framesOf(), flashes: { maxPerSecond: 3, at: 0, inPlace: { maxPerSecond: 3, at: 0 } } }));
  assert.equal(pass.message, `No more than ${max} flashes in any second in the first view over 300 frames; frames came every 17 ms while the screen changed, so a shorter flash is not seen.`);
  assert.equal(motionEvaluators["motion.flashes"](rule, built({ frames: framesOf({ count: 0 }), flashes })), null);
  assert.equal(motionEvaluators["motion.flashes"](rule, built({})), null);
});

test("moving content with a recording not above maxMovingMs is null with its note", () => {
  const rule = ruleFor("motion.moving");
  const max = rule.threshold.maxMovingMs;
  const m = built({ frames: framesOf({ windowMs: max }), moving: [] });
  assert.equal(motionEvaluators["motion.moving"](rule, m), null);
  assert.deepEqual(m.motion.notes, ["The recording lasted 5 s, not more than 5 s; moving content was not checked."]);
});

test("moving content with and without a control", () => {
  const rule = ruleFor("motion.moving");
  const list = [{ selector: "div#ticker", box: { x: 0, y: 96, width: 800, height: 64 }, firstMs: 0, lastMs: 6980, seconds: 7 }];
  const none = motionEvaluators["motion.moving"](rule, built({ frames: framesOf(), moving: list }, { pauseControls: [] }));
  assert.equal(none.level, "fail");
  assert.equal(none.message, MOVING_FAIL);
  assert.deepEqual(none.evidence, ["div#ticker moved from 0 to 6980 ms"]);
  const withOne = motionEvaluators["motion.moving"](rule, built({ frames: framesOf(), moving: list }, { pauseControls: [{ name: "Stop the news", selector: "button.stop" }] }));
  assert.equal(withOne.level, "pass");
  assert.equal(withOne.message, 'Content moves for more than 5 s and a control named "Stop the news" was found; whether it pauses that content is for the reviewer.');
  const nothing = motionEvaluators["motion.moving"](rule, built({ frames: framesOf(), moving: [] }));
  assert.equal(nothing.message, "Nothing moved for more than 5 s in the first view over the 7 s recorded after load.");
});

test("banding gives nothing without a gradient", () => {
  const rule = ruleFor("motion.banding");
  assert.equal(motionEvaluators["motion.banding"](rule, built({}, { banding: [] })), null);
  const pass = motionEvaluators["motion.banding"](rule, built({}, { banding: [{ selector: "div#smooth", axis: "row", steps: 256, widestBandPx: 2, levelStep: 1 }] }));
  assert.equal(pass.message, "1 gradient shows no band wider than 32 px.");
});

test("MR3 skips a scroll-linked animation and notes it", { skip: noBrowser }, async () => {
  const result = await run("scroll-linked-only.html");
  const r = report(result);
  const linked = r.exact.animations.filter((a) => a.scrollLinked === true);
  assert.equal(linked.length, 1, show(result));
  assert.equal(findingOf(result, "motion.easing"), undefined, show(result));
  assert.ok(
    r.notes.includes("1 animation linked to scroll (animation-timeline) is not judged for easing: the scroll position is its curve."),
    r.notes.join("\n"),
  );
});

test("MR1 and MR2 give nothing on a page whose only animation is linked to scroll", { skip: noBrowser }, async () => {
  const result = await run("scroll-linked-only.html");
  for (const id of ["motion.micro-duration", "motion.transition-duration", "motion.sameness"]) assert.equal(findingOf(result, id), undefined, `${id}\n${show(result)}`);
  assert.ok(report(result).exact.animations.every((a) => a.entrance === false), show(result));
});

test("a scroll-linked animation has no length: MR1 and MR2 leave it out", () => {
  const linked = (trigger) => ({ selector: "div.bar", name: "grow", kind: "animation", trigger, step: "load", endMs: 0, delayMs: 0, durationMs: 0, easing: "linear", scrollLinked: true, properties: ["transform"], from: {}, to: {}, moves: true, entrance: false, layoutProps: [] });
  for (const [id, trigger] of [["motion.micro-duration", "hover"], ["motion.transition-duration", "load"], ["motion.transition-duration", "scroll"]]) {
    assert.equal(motionEvaluators[id](ruleFor(id), built({}, { animations: [linked(trigger)] })), null, `${id} ${trigger}`);
  }
  const both = motionEvaluators["motion.transition-duration"](ruleFor("motion.transition-duration"), built({}, { animations: [linked("load"), { ...linked("load"), selector: "p.in", scrollLinked: false, endMs: 300 }] }));
  assert.equal(both.message, "1 transition or entrance finishes within 1000 ms, delay included.");
});

test("the MR3 note is plural for more than one scroll-linked animation", () => {
  const linked = (selector) => ({ selector, name: "grow", kind: "animation", trigger: "load", step: "load", endMs: 0, delayMs: 0, durationMs: 0, easing: "linear", scrollLinked: true, properties: ["transform"], from: {}, to: {}, moves: true, entrance: false, layoutProps: [] });
  const m = built({}, { animations: [linked("div.a"), linked("div.b")] });
  motionEvaluators["motion.easing"](ruleFor("motion.easing"), m);
  assert.deepEqual(m.motion.notes, ["2 animations linked to scroll (animation-timeline) are not judged for easing: the scroll position is their curve."]);
});

test("MR3 still hints a linear time animation", { skip: noBrowser }, async () => {
  const result = await run("scroll-linked.html");
  const f = findingOf(result, "motion.easing");
  assert.equal(f?.level, "hint", show(result));
  assert.ok(f.message.startsWith("1 moving animation runs at a constant speed (linear)."), f.message);
  assert.ok(f.evidence.every((e) => !e.includes("grow")), f.evidence.join("\n"));
});

test("an entrance on word spans taken out after it is read on the element that held them", { skip: noBrowser }, async () => {
  const result = await run("entrances-unwrapped.html");
  const same = findingOf(result, "motion.sameness");
  // The three fades and the rise of the six words: two animations, not three fades alone.
  assert.equal(same?.level, "pass", show(result));
  assert.equal(same.message, "The 9 entrances use 2 different animations.");
});
