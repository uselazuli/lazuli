import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { targetKey } from "../project/match.mjs";
import { bounded } from "./states.mjs";
import {
  ANALYSIS_CAP_MS, BAND_LEVELS, CELL_PX, FILM_OFFSETS_MS, LAYOUT_PROPS, MAX_SHIFT_PX, MIN_MOVING_SECONDS, MOTION_CAP_MS, MOVE_PROPS,
  PASS_CAP_MS, PAUSE_WORDS, PIXEL_NOISE, QUIET_MS, SCROLL_SETTLE_MS, SHIFT_GAP_MS, SHIFT_WINDOW_MS, STEP_WINDOW_MS, recordPass,
} from "./timeline.mjs";

// The motion measurer. It never touches the page it is given: at the first width of a run it records its
// own passes through recordPass (which opens, guards and closes its own pages). Pass A records the
// default motion (animation inventory, long frames, layout shifts); pass B records frames over the same
// window and steps, and a lossless clip of each gradient at rest; pass C repeats pass A with reduced motion
// asked for, only when something moved in pass A, and its inventory is compared exactly with pass A's.
// Pass B's frames and clips are analyzed in a blank page of their own context (every request aborted):
// settle and moving content over the load window, flashes over the whole pass, bands per gradient, and a
// filmstrip for the reviewer.
// Readings are split into exact (the same on every run of a page: the inventory without times, the reduced
// comparison, banding and pause controls) and timed (start times, long frames, layout shift, frames,
// settle, flashes, moving content: machine and timing dependent).

const contrastSource = readFileSync(new URL("./in-page/contrast.js", import.meta.url), "utf8");
const framesSource = readFileSync(new URL("./in-page/frames.js", import.meta.url), "utf8");
// Filmstrip label strip above each tile, in px (layout of the review image, not a reading).
const LABEL_PX = 20;

// Sampling limit, noted when it cuts: the moved elements listed for the layout shift.
const MAX_LISTED = 10;

// The rules each pass reads, named in a note when the pass fails.
const DEFAULT_IDS = [
  "motion.micro-duration", "motion.transition-duration", "motion.easing", "motion.properties",
  "motion.sameness", "motion.reduced", "motion.long-frames", "motion.layout-shift",
];
const REDUCED_IDS = ["motion.reduced"];
const FRAMES_IDS = ["motion.settle", "motion.banding", "motion.flashes", "motion.moving"];

const plural = (n, one, many) => (n === 1 ? one : many);
const joined = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const firstLine = (err) => String(err?.message ?? err).split("\n")[0];
const sortedKeys = (o) => Object.fromEntries(Object.keys(o ?? {}).sort().map((k) => [k, o[k]]));

// The rule names (else the measure ids) of the selected rules among ids.
function names(ids, rules) {
  const list = (rules ?? []).filter((r) => ids.includes(r.measure)).map((r) => r.name);
  return list.length > 0 ? list : ids;
}

// "<names> was not checked" or "were not checked", by how many names there are.
const notChecked = (ids, rules) => {
  const list = names(ids, rules);
  return `${joined(list)} ${plural(list.length, "was", "were")} not checked`;
};

function failure(which, err, ids, rules) {
  return `The ${which} failed: ${firstLine(err)}; ${notChecked(ids, rules)}.`;
}

// The whole measure's cap (MOTION_CAP_MS): each pass and the analysis get what is left
// of it, at most their own cap. A step skipped or stopped by it leaves this note and null readings.
const leftOf = (budget) => budget.capMs - (Date.now() - budget.started);
function capNote(budget, which, ids, rules) {
  return `The ${which} did not finish within the ${budget.capMs} ms cap of the whole motion measure; ${notChecked(ids, rules)}.`;
}

// Runs work(capMs) within what is left of the budget; null and a note when it is past the cap or fails.
async function withinCap(budget, which, ids, rules, notes, ownCapMs, work) {
  const left = leftOf(budget);
  if (left <= 0) {
    notes.push(capNote(budget, which, ids, rules));
    return null;
  }
  try {
    return await work(Math.min(ownCapMs, left));
  } catch (err) {
    notes.push(leftOf(budget) <= 0 ? capNote(budget, which, ids, rules) : failure(which, err, ids, rules));
    return null;
  }
}

// A move property ends at rest: none, an identity matrix or only zeros (translateY(0px), 0px).
function atRest(value) {
  const v = String(value).trim();
  if (v === "none" || v === "matrix(1, 0, 0, 1, 0, 0)" || v === "matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)") return true;
  const numbers = v.match(/-?\d*\.?\d+(?:e-?\d+)?/g);
  return !!numbers && numbers.every((n) => Number(n) === 0);
}

const STEP_KIND = new Set(["hover", "focus", "click"]);

// Pass records -> the inventory of animations on kept elements in view at the end of their phase.
// Each target's kept and inView are read once, when the phase it first appeared in ends (the recorder
// reads new targets after the load window and after each step).
function inventory(pass) {
  const targets = new Map(pass.targets.map((t) => [t.index, t]));
  const steps = new Map(pass.steps.map((s) => [`${s.kind} ${s.id}`, s]));
  const order = new Map([["load", 0], ...pass.steps.map((s, i) => [`${s.kind} ${s.id}`, i + 1])]);
  const records = [];
  const seen = new Set();
  let unread = 0;
  let timed = 0;
  for (const a of pass.animations) {
    const t = a.target === null || a.target === undefined ? null : targets.get(a.target);
    if (!t || !t.kept || !t.inView) {
      unread += 1;
      continue;
    }
    const selector = `${t.selector}${a.pseudo ?? ""}`;
    const properties = [...a.properties].sort();
    // The reverse transition after the pointer leaves or the element blurs is recorded under the same
    // step: the first of a target, kind, name and properties in a step counts, later ones do not.
    const key = JSON.stringify([a.step, a.target, a.pseudo ?? null, a.kind, a.name, properties]);
    if (seen.has(key)) continue;
    seen.add(key);
    // Trigger: load for the load window; a step's kind only when the animation
    // starts within STEP_WINDOW_MS of the step and, for a hover, focus or click, runs on the element the
    // step acted on, holds it or sits inside it; anything else is "time", judged by no duration cutoff.
    let trigger = "load";
    if (a.step !== "load") {
      const step = steps.get(a.step);
      const soon = !!step && a.startMs - step.startMs <= STEP_WINDOW_MS;
      if (step && soon && step.kind === "scroll") trigger = "scroll";
      else if (step && soon && STEP_KIND.has(step.kind) && a.related === true) trigger = step.kind;
      else trigger = "time";
    }
    if (trigger === "time") timed += 1;
    const from = sortedKeys(a.from);
    const to = sortedKeys(a.to);
    const endMs = a.iterations === "infinite" ? null : Math.round(a.delayMs + a.durationMs * a.iterations);
    const moves = MOVE_PROPS.some((p) => (p in from || p in to) && from[p] !== to[p]);
    const opacityRises = "opacity" in from && Number(from.opacity) < 1 && Number(to.opacity ?? 1) > Number(from.opacity);
    const returns = MOVE_PROPS.some((p) => p in to && from[p] !== to[p] && atRest(to[p]));
    records.push({
      order: order.get(a.step) ?? order.size,
      startMs: a.startMs,
      record: {
        selector,
        name: a.name,
        kind: a.kind,
        trigger,
        step: a.step,
        endMs,
        delayMs: Math.round(a.delayMs),
        durationMs: Math.round(a.durationMs),
        easing: a.easing,
        scrollLinked: a.scrollLinked === true,
        properties,
        from,
        to,
        moves,
        entrance: (trigger === "load" || trigger === "scroll") && endMs !== null && a.scrollLinked !== true && (opacityRises || returns),
        layoutProps: properties.filter((p) => LAYOUT_PROPS.includes(p)),
      },
    });
  }
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  records.sort(
    (x, y) =>
      x.order - y.order || cmp(x.record.selector, y.record.selector) || cmp(x.record.name, y.record.name) || cmp(x.record.kind, y.record.kind) || cmp(x.record.trigger, y.record.trigger),
  );
  return {
    animations: records.map((r) => r.record),
    starts: records.map((r) => ({ selector: r.record.selector, name: r.record.name, step: r.record.step, startMs: Math.round(r.startMs - pass.loadMs) })),
    unread,
    timed,
  };
}

// The step label a page time falls in: the last step started at or before it, else the load window.
function stepAt(pass, ms) {
  let label = "load";
  for (const s of pass.steps) if (s.startMs <= ms) label = `${s.kind} ${s.id}`;
  return label;
}

// Layout shift: the largest session window (shifts less than SHIFT_GAP_MS apart, at most SHIFT_WINDOW_MS
// from its first) over shifts without recent input. Each shift's value is credited to every source of it
// that the walk keeps (hidden or clipped sources are left out).
function shiftOf(pass, notes) {
  const targets = new Map(pass.targets.map((t) => [t.index, t]));
  const windows = [];
  let current = null;
  for (const s of [...pass.shifts].filter((x) => !x.hadRecentInput).sort((a, b) => a.startMs - b.startMs)) {
    if (!current || s.startMs - current.last >= SHIFT_GAP_MS || s.startMs - current.first >= SHIFT_WINDOW_MS) {
      current = { first: s.startMs, last: s.startMs, score: 0, shifts: [] };
      windows.push(current);
    }
    current.score += s.value;
    current.last = s.startMs;
    current.shifts.push(s);
  }
  const best = windows.reduce((b, w) => (b === null || w.score > b.score ? w : b), null);
  if (!best) return { score: 0, top: [] };
  const by = new Map();
  for (const s of best.shifts) {
    for (const i of s.sources) {
      const t = targets.get(i);
      if (!t || !t.kept) continue;
      by.set(t.selector, (by.get(t.selector) ?? 0) + s.value);
    }
  }
  const top = [...by].map(([selector, value]) => ({ selector, value })).sort((a, b) => b.value - a.value || (a.selector < b.selector ? -1 : 1));
  if (top.length > MAX_LISTED) notes.push(`The ${MAX_LISTED} elements that moved most of ${top.length} are listed.`);
  return { score: best.score, top: top.slice(0, MAX_LISTED) };
}

function pushNew(notes, list) {
  for (const n of list) if (!notes.includes(n)) notes.push(n);
}

// Whether an accessible name holds one of PAUSE_WORDS as a whole word.
const pauseWord = (name) => String(name ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => PAUSE_WORDS.includes(w));

// The kept element at the center of a box (CSS px), from the snapshot grid of pass B, or null.
function elementAt(points, box) {
  if (!points) return null;
  const i = Math.min(points.cols - 1, Math.max(0, Math.round((box.x + box.width / 2) / points.step)));
  const j = Math.min(points.rows - 1, Math.max(0, Math.round((box.y + box.height / 2) / points.step)));
  const k = points.at[j * points.cols + i];
  return k >= 0 ? points.selectors[k] : null;
}

// The last frame at or before each offset from a phase start: [{ offset, col, index }], col being the
// offset's place in FILM_OFFSETS_MS (an offset with no frame yet leaves its column empty).
function filmPicks(frames, start) {
  const picks = [];
  FILM_OFFSETS_MS.forEach((offset, col) => {
    let index = -1;
    for (let i = 0; i < frames.length && frames[i].t <= start + offset; i++) index = i;
    if (index >= 0) picks.push({ offset, col, index });
  });
  return picks;
}

// In the analysis page: decodes a PNG (base64) losslessly to an ImageData.
export const DECODE = `async (b64) => {
  const blob = await (await fetch("data:image/png;base64," + b64)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const cv = new OffscreenCanvas(bmp.width, bmp.height);
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return g.getImageData(0, 0, cv.width, cv.height);
}`;

// Pass B's frames and gradient clips, analyzed in a blank page of the given context (its own, every request
// aborted; the caller closes it). Frames go in one by one, decoded in the page; the analyzer's result is
// taken at the last frame of the load window (settle, moving content) and at the end (flashes, with the
// movers).
async function analyzePass(context, b, o) {
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.evaluate(`window.__lazuliFrames = (${framesSource})(${contrastSource}); window.__lazuliDecode = ${DECODE};`);
  const frames = b.frames?.frames ?? [];
  let load = null;
  let all = null;
  if (frames.length > 0) {
    // The load window's reading: settle leaves out the areas that keep moving (its own moving content and
    // the endless animations), which moving content judges instead.
    await page.evaluate(([options, endless]) => {
      window.__lazuliRun = { options, analyzer: null, load: null };
      window.__lazuliLoad = (analyzer) => {
        const first = analyzer.result();
        return analyzer.result({ settleIgnore: [...endless, ...first.moving.map((m) => m.box)] });
      };
    }, [o.analyzer, o.endless]);
    for (const f of frames) {
      await page.evaluate(async ([b64, t]) => {
        const run = window.__lazuliRun;
        const img = await window.__lazuliDecode(b64);
        // Frames are at a share of the viewport: the scale is read from the first frame.
        run.analyzer ??= window.__lazuliFrames.createAnalyzer({ ...run.options, scale: img.width / run.options.viewportWidth });
        if (run.load === null && t > run.options.loadEndMs) run.load = window.__lazuliLoad(run.analyzer);
        run.analyzer.push(img, t);
      }, [f.png.toString("base64"), f.t]);
    }
    // Flashes over the whole pass, with only real movement left out: cells
    // where a shift was found and the boxes of animations that change a move property.
    ({ load, all } = await page.evaluate((movers) => {
      const run = window.__lazuliRun;
      const plain = (r) => ({ count: r.count, changeIntervalMs: r.changeIntervalMs, changedAt: r.changedAt, settle: r.settle, moving: r.moving, flashes: r.flashes, notes: r.notes });
      const load = run.load ?? window.__lazuliLoad(run.analyzer);
      const all = run.analyzer.result({ movers });
      return { load: plain(load), all: plain(all) };
    }, o.movers));
  }
  let film = null;
  if (frames.length > 0) {
    const rows = [{ phase: "load", picks: filmPicks(frames, b.loadMs) }];
    for (const s of b.steps) {
      if (!all.changedAt.some((t) => t > s.startMs && t <= s.endMs)) continue;
      rows.push({ phase: `${s.kind} ${s.id}`, picks: filmPicks(frames, s.startMs) });
    }
    const tiles = rows.flatMap((r, row) => r.picks.map((p) => ({ row, col: p.col, label: `${r.phase} +${p.offset} ms`, b64: frames[p.index].png.toString("base64") })));
    if (tiles.length > 0) {
      const b64 = await page.evaluate(async ([tiles, rowCount, label]) => {
        const imgs = [];
        for (const t of tiles) imgs.push(await window.__lazuliDecode(t.b64));
        const w = imgs[0].width;
        const h = imgs[0].height;
        const cols = Math.max(...tiles.map((t) => t.col)) + 1;
        const cv = new OffscreenCanvas(cols * w, rowCount * (h + label));
        const g = cv.getContext("2d");
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, cv.width, cv.height);
        g.font = `${label - 6}px sans-serif`;
        g.textBaseline = "middle";
        tiles.forEach((t, k) => {
          const x = t.col * w;
          const y = t.row * (h + label);
          g.fillStyle = "#000000";
          g.fillText(t.label, x + 4, y + label / 2);
          g.putImageData(imgs[k], x, y + label);
        });
        const bytes = new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer());
        let s = "";
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return btoa(s);
      }, [tiles, rows.length, LABEL_PX]);
      film = Buffer.from(b64, "base64");
    }
  }
  const banding = [];
  for (const shot of b.gradientShots ?? []) {
    const r = await page.evaluate(async ([b64, bandLevels]) => window.__lazuliFrames.bandsOf(await window.__lazuliDecode(b64), { bandLevels }), [shot.png.toString("base64"), BAND_LEVELS]);
    banding.push({ selector: shot.selector, axis: r?.axis ?? null, steps: r?.steps ?? 0, widestBandPx: r?.widestBandPx ?? 0, levelStep: r?.levelStep ?? 0 });
  }
  return { load, all, film, banding };
}

// Pass B: frames over the same window and steps, the gradients and the snapshot; its readings go into the
// report. A failed recording or analysis leaves its readings null and a note naming the unchecked rules.
async function framesPass(page, ctx, report, notes, inventoryA, budget) {
  const rules = ctx.rules ?? [];
  const threshold = (id) => rules.find((r) => r.measure === id)?.threshold ?? null;
  const full = rules.some((r) => r.measure === "motion.moving" || r.measure === "motion.flashes");
  const b = await withinCap(budget, "frames recording", FRAMES_IDS, ctx.rules, notes, PASS_CAP_MS, (capMs) =>
    recordPass(ctx, { frames: true, fullWindow: full, gradients: true, snapshot: true, capMs }),
  );
  if (!b) return;
  // Pass B's own "Recording ended" note is left out: its window is reported in timed.frames.
  pushNew(notes, b.notes.filter((n) => !n.startsWith("Recording ended ")));
  report.method = b.frames?.method ?? null;
  report.exact.pauseControls = [
    ...b.actions.filter((x) => pauseWord(x.name)).map((x) => ({ name: x.name, selector: x.selector })),
    ...(b.snapshot?.media ?? []).map((m) => ({ name: `${m.kind} controls`, selector: m.selector })),
  ];
  // Boxes, read after the window, of the elements of pass B's inventory: movers (an animation changes a move
  // property) for the flashes reading, endless ones (infinite iterations) for settle.
  const invB = inventory(b).animations;
  const boxesOf = (list) => {
    const selectors = new Set(list.map((x) => x.selector.replace(/::.*$/, "")));
    return (b.snapshot?.targets ?? []).filter((t) => selectors.has(t.selector) && t.box && t.box.width > 0 && t.box.height > 0).map((t) => t.box);
  };
  const movers = boxesOf(invB.filter((x) => x.moves));
  const endless = boxesOf(invB.filter((x) => x.endMs === null));
  const flashRule = threshold("motion.flashes");
  let flash = null;
  if (flashRule) {
    const { maxFlashes: _max, ...keys } = flashRule;
    flash = keys;
  }
  const maxMovingMs = threshold("motion.moving")?.maxMovingMs;
  const scrolls = b.steps.filter((s) => s.kind === "scroll").map((s) => ({ fromMs: s.startMs, toMs: s.scrollEndMs ?? s.endMs }));
  const analyzer = {
    viewportWidth: ctx.width,
    loadMs: b.loadMs,
    loadEndMs: b.loadMs + b.windowMs,
    quietMs: QUIET_MS,
    cellPx: CELL_PX,
    pixelNoise: PIXEL_NOISE,
    minMovingSeconds: MIN_MOVING_SECONDS,
    maxMovingMs: Number.isFinite(maxMovingMs) ? maxMovingMs : Infinity,
    flash,
    filmOffsets: FILM_OFFSETS_MS,
    maxShiftPx: MAX_SHIFT_PX,
    scrolls,
    scrollSettleMs: SCROLL_SETTLE_MS,
  };
  // The analysis context opens in the browser of the given page; that page itself is never used.
  const browser = page.context().browser();
  let context = null;
  const out = await withinCap(budget, "frame analysis", FRAMES_IDS, ctx.rules, notes, ANALYSIS_CAP_MS, async (capMs) => {
    try {
      if (!browser) throw new Error("no browser was found to open the analysis page");
      context = await browser.newContext();
      const work = analyzePass(context, b, { analyzer, movers, endless });
      // Past the cap the work runs on against a closed context; its rejection is expected.
      work.catch(() => {});
      return await bounded(work, capMs, "the frame analysis");
    } finally {
      if (context) await context.close().catch(() => {});
    }
  });
  if (!out) return;
  report.exact.banding = out.banding;
  const kept = b.frames?.frames.length ?? 0;
  report.timed.frames = { method: report.method, count: kept, cut: b.frames?.cut ?? false, changeIntervalMs: out.all?.changeIntervalMs ?? null, windowMs: b.windowMs };
  if (b.frames?.cut) notes.push(`${kept} frames were kept of ${b.frames.seen}; later frames were not read.`);
  if (!out.load) {
    notes.push(`No frame was captured; ${notChecked(FRAMES_IDS.filter((id) => id !== "motion.banding"), ctx.rules)}.`);
    return;
  }
  pushNew(notes, out.all.notes);
  const rel = (t) => (t === null ? null : Math.round(t - b.loadMs));
  const ignored = out.load.settle.ignoredAreas ?? 0;
  if (out.load.settle.allLeftOut) {
    // Every cell that changed after load is an area that keeps moving: nothing was compared, so no reading.
    notes.push("Every area that changed keeps moving; settle was not judged.");
  } else {
    const lastChangeMs = Math.round(out.load.settle.lastChangeMs);
    // Unsettled against the end of the load window, not the last frame: the capture sends no frame while
    // nothing changes.
    report.timed.settle = { lastChangeMs, unsettled: lastChangeMs > b.windowMs - QUIET_MS, ignoredAreas: ignored };
  }
  if (ignored > 0) notes.push(`${ignored} ${plural(ignored, "area that keeps moving was", "areas that keep moving were")} left out of settle; ${plural(ignored, "it is", "they are")} judged by moving content (WCAG 2.2.2).`);
  report.timed.moving = out.load.moving.map((m) => ({ selector: elementAt(b.snapshot?.points, m.box), box: m.box, firstMs: rel(m.firstMs), lastMs: rel(m.lastMs), seconds: m.seconds }));
  if (out.all.flashes) {
    const f = out.all.flashes;
    report.timed.flashes = { maxPerSecond: f.maxPerSecond, at: rel(f.at), inPlace: { maxPerSecond: f.inPlace.maxPerSecond, at: rel(f.inPlace.at) } };
  }
  const changedAfterLoad = out.load.changedAt.some((t) => t > b.loadMs);
  if (changedAfterLoad && (inventoryA ?? inventory(b).animations).length === 0) {
    notes.push("The screen changed after load with no CSS or Web Animation running: motion driven by script is read from frames only; its durations and curves are not read.");
  }
  if (out.film) {
    const file = path.join(ctx.cwd, ".lazuli", "motion", targetKey(ctx.target, ctx.cwd), "filmstrip.png");
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, out.film);
    report.written.push(file);
    notes.push(`Frames for review: ${file}`);
  }
}

// Passes A, B and C of the target at the first width of the run; null at any other width.
// capMs: the whole measure's cap (MOTION_CAP_MS; tests pass a smaller one).
export async function measureMotion(page, ctx, { capMs = MOTION_CAP_MS } = {}) {
  const started = Date.now();
  const budget = { capMs, started };
  const first = await ctx.once("motion.first-width", () => ctx.width);
  const held = await ctx.once("motion.report", () => ({ report: null }));
  if (ctx.width !== first) {
    const note = `Motion was recorded at ${first} px only (the first width of the run).`;
    if (held.report && !held.report.notes.includes(note)) held.report.notes.push(note);
    return null;
  }
  const notes = [];
  const report = {
    width: ctx.width,
    local: null,
    method: null,
    steps: null,
    exact: { animations: null, reduced: null, banding: null, pauseControls: null },
    timed: { starts: null, longFrames: null, longFrameApi: null, shift: null, frames: null, settle: null, flashes: null, moving: null },
    written: [],
    notes,
    elapsedMs: null,
  };
  held.report = report;

  const a = await withinCap(budget, "default recording", DEFAULT_IDS, ctx.rules, notes, PASS_CAP_MS, (cap) => recordPass(ctx, { capMs: cap }));
  if (a) {
    pushNew(notes, a.notes);
    report.local = a.local;
    report.steps = a.steps.map((s) => ({ id: s.id, kind: s.kind, selector: s.selector, name: s.name, startMs: Math.round(s.startMs - a.loadMs), endMs: Math.round(s.endMs - a.loadMs) }));
    const inv = inventory(a);
    report.exact.animations = inv.animations;
    report.timed.starts = inv.starts;
    if (inv.unread > 0) {
      notes.push(`${inv.unread} ${plural(inv.unread, "animation ran on an element hidden, clipped or outside the screen; it was", "animations ran on elements hidden, clipped or outside the screen; they were")} not read.`);
    }
    if (inv.timed > 0) {
      notes.push(
        `${inv.timed} ${plural(inv.timed, "animation", "animations")} started during a step but not on the element it acted on, or more than ${STEP_WINDOW_MS} ms after it; ${plural(inv.timed, "its duration was", "their durations were")} not judged.`,
      );
    }
    report.timed.longFrameApi = a.longFrameApi;
    report.timed.longFrames = a.longFrameApi === null
      ? null
      : a.longFrames
          .filter((f) => f.startMs >= a.loadMs)
          .map((f) => ({ startMs: Math.round(f.startMs - a.loadMs), durationMs: f.durationMs, step: stepAt(a, f.startMs) }));
    report.timed.shift = shiftOf(a, notes);

    const moving = inv.animations.filter((x) => x.moves);
    if (moving.length === 0) {
      notes.push("Nothing moved in the default run, so reduced motion was not compared.");
    } else {
      const c = await withinCap(budget, "reduced recording", REDUCED_IDS, ctx.rules, notes, PASS_CAP_MS, (cap) => recordPass(ctx, { reduced: true, capMs: cap }));
      if (c) {
        pushNew(notes, c.notes);
        // Paired by selector and name, each reduced record used once (selectors can repeat).
        const pool = inventory(c).animations.filter((x) => x.moves && x.durationMs > 0);
        const kept = [];
        for (const d of moving) {
          const i = pool.findIndex((x) => x.selector === d.selector && x.name === d.name);
          if (i < 0) continue;
          pool.splice(i, 1);
          kept.push({ selector: d.selector, name: d.name, properties: d.properties });
        }
        report.exact.reduced = { moving: moving.length, kept };
      }
    }
  }
  await framesPass(page, ctx, report, notes, report.exact.animations, budget);
  report.elapsedMs = Date.now() - started;
  return report;
}
