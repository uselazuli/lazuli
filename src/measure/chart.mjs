import fs from "node:fs/promises";
import path from "node:path";
import { targetKey } from "../project/match.mjs";
import { restOn, restOff } from "./at-rest.mjs";
import { bounded } from "./states.mjs";
import { DECODE } from "./motion.mjs";
import { cvdSource } from "./cvd.mjs";
import { READER_OPTS, readChart } from "./chart-read.mjs";

// The chart measurer. A page measurer that reads the shared page and never acts on it: with
// the page at rest, the composition reader `read: "chart"` lists the charts (chart-read.mjs turns each into a
// reading), the part of each chart in the first view is clipped losslessly with page.screenshot (a canvas only once two clips are
// byte-equal), and the clips go to a blank analysis context (every request aborted) where in-page/cvd.js
// reads canvas colors in buckets and simulates each view for the review sheet. The evaluators
// (src/report/evaluators/chart.mjs) compare the series colors with the same library in Node.

// Definitions and measurement constants fixed before any chart was measured, never rule
// cutoffs and never edited after a reading.
// A canvas color bucket covering less than this share of the clip is antialiasing, text or grid, not a series.
export const MIN_SERIES_SHARE = 0.005;
// A canvas is read once two clips this far apart are byte-equal, in at most this many rounds (every
// unsettled canvas is clipped in each round, so the wait does not grow with the canvas count).
export const CANVAS_GAP_MS = 250;
export const CANVAS_TRIES = 8;
// Sheet display width per tile, in px (layout of the review image, not a reading).
export const TILE_PX = 480;
// Sheet label strips, in px: one per row (the chart) and one above each tile (the view).
export const ROW_LABEL_PX = 24;
export const TILE_LABEL_PX = 20;
// Time cap of the whole measure at one width (a cap, not a cutoff).
export const CHART_CAP_MS = 30000;
// After the cap, the stray work is awaited this long before cleanup (a cap, not a cutoff).
export const CLEANUP_CAP_MS = 5000;

export const CHART_IDS = ["chart.baseline", "chart.label-size", "chart.direct-labels", "chart.categories", "chart.cvd"];
// With ctx.sheets false (the post-edit check) nothing is
// written into the project: svg charts are not clipped, canvases are clipped only to read their colors, and the
// report carries this note instead of the sheet.
export const NO_SHEET_NOTE = "No chart sheet was written: the post-edit check writes none; a check-design run that includes the data area writes it.";
// The tiles of a sheet row: the capture as it is, then the simulated views.
export const SHEET_VIEWS = ["normal", "protanopia", "deuteranopia", "tritanopia", "grayscale"];

let script;

const plural = (n, one, many) => (n === 1 ? one : many);
const joined = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
const firstLine = (err) => String(err?.message ?? err).split("\n")[0];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// "<names> was not checked" or "were not checked": the selected rules' names, else the measure ids.
function notChecked(rules) {
  const list = (rules ?? []).filter((r) => CHART_IDS.includes(r.measure)).map((r) => r.name);
  const names = list.length > 0 ? list : CHART_IDS;
  return `${joined(names)} ${plural(names.length, "was", "were")} not checked`;
}

// The labels of the review sheet: one per row (the chart number and its selector) and the view name of each
// tile. Nothing else is written on the sheet: no file name, host or path.
export function sheetLabels(charts) {
  return { rows: charts.map((c, i) => `chart ${i + 1}: ${c.selector}`), tiles: [...SHEET_VIEWS] };
}

// The clip of a chart (images only of what lies in the first view, never fullPage): its
// painted part (the reader's visible box, page coordinates) cut by the first view and moved to viewport
// coordinates, rounded inward to whole px; null when nothing of it is in the first view.
function clipOf(visible, view) {
  if (!visible) return null;
  const left = Math.max(visible.x, view.x);
  const top = Math.max(visible.y, view.y);
  const x = Math.ceil(left - view.x);
  const y = Math.ceil(top - view.y);
  const w = Math.floor(Math.min(visible.x + visible.w, view.x + view.w) - view.x) - x;
  const h = Math.floor(Math.min(visible.y + visible.h, view.y + view.h) - view.y) - y;
  return w >= 1 && h >= 1 ? { x, y, width: w, height: h } : null;
}

// The work of one measure. Every page call checks state.cancelled first; restOff is never run
// here (only the outer finally runs it).
async function work(page, ctx, state) {
  const guard = () => {
    if (state.cancelled) throw new Error("cancelled");
  };
  const notes = [];
  script ??= await fs.readFile(new URL("./in-page/composition.js", import.meta.url), "utf8");
  guard();
  await page.evaluate(restOn());
  guard();
  const raw = await page.evaluate(`(${script})(${JSON.stringify(READER_OPTS)})`);
  notes.push(...raw.notes);
  const found = [];
  for (const r of raw.charts) {
    const reading = readChart(r);
    if (reading) found.push({ raw: r, reading });
  }
  if (found.length === 0) return { charts: [], notes, written: [] };
  // What each reading could not read (the canvas note, an axis that is not linear, cut samples).
  for (const f of found) notes.push(...f.reading.notes);

  // Captures: svg charts once, canvases in rounds until two clips are byte-equal. Only the part in the first
  // view is captured, without fullPage (which captures beyond the viewport and fires resize on the page);
  // a chart outside the first view is read from its markup only.
  guard();
  const view = await page.evaluate("({ x: scrollX, y: scrollY, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight })");
  const shoot = async (clip) => {
    guard();
    return page.screenshot({ type: "png", clip, caret: "initial" });
  };
  const items = found.map(({ raw: r, reading }) => {
    const clip = clipOf(r.visible, view);
    if (!r.visible) {
      notes.push(`${r.selector}: nothing of the chart paints inside its scroll box; it was not captured.`);
    } else if (!clip) {
      const where = r.visible.y >= view.y + view.h ? "below the first view" : "outside the first view";
      notes.push(reading.kind === "canvas"
        ? `${r.selector}: ${where}; its pixels were not read.`
        : `${r.selector}: ${where}; it was read from its markup and is not on the sheet.`);
    } else {
      // The larger of the two cuts, across or down.
      const cut = Math.round(Math.max(r.box.w - r.visible.w, r.box.h - r.visible.h));
      if (cut >= 1) notes.push(`${r.selector}: ${cut} px of the chart lie outside its scroll box; the capture shows the visible part.`);
      // From the unrounded geometry against the view: the inward rounding of the clip is
      // silent; the note shows only when more than 1 px lies outside, across or down.
      const v = r.visible;
      const across = Math.max(0, view.x - v.x) + Math.max(0, v.x + v.w - (view.x + view.w));
      const down = Math.max(0, view.y - v.y) + Math.max(0, v.y + v.h - (view.y + view.h));
      const outside = Math.max(across, down);
      if (outside > 1) notes.push(`${r.selector}: ${Math.round(outside)} px of the chart lie outside the first view; the capture shows the part in view.`);
    }
    return { reading, clip, png: null, settled: reading.kind === "svg" };
  });
  const sheet = ctx.sheets !== false;
  if (!sheet) notes.push(NO_SHEET_NOTE);
  if (sheet) for (const it of items) if (it.clip && it.reading.kind === "svg") it.png = await shoot(it.clip);
  const canvases = items.filter((it) => it.clip && it.reading.kind === "canvas");
  for (const it of canvases) it.png = await shoot(it.clip);
  for (let round = 1; round < CANVAS_TRIES && canvases.some((it) => !it.settled); round++) {
    await wait(CANVAS_GAP_MS);
    for (const it of canvases.filter((x) => !x.settled)) {
      const next = await shoot(it.clip);
      it.settled = next.equals(it.png);
      it.png = next;
    }
  }
  for (const it of canvases) {
    if (!it.settled) notes.push(`${it.reading.selector}: the canvas was still changing after ${(CANVAS_TRIES - 1) * CANVAS_GAP_MS} ms; its colors were not read.`);
  }

  const charts = items.map((it) => ({
    ...it.reading,
    colors: it.reading.kind === "svg" ? { source: "dom", list: it.reading.series.map((s) => ({ hex: s.color, share: null })) } : null,
  }));
  // A canvas that never settled is left out of the sheet (its last clip is mid-redraw).
  const shot = items.filter((it) => it.png && it.settled);
  if (shot.length === 0) return { charts, notes, written: [] };

  // The analysis context (the browser may be unknown).
  guard();
  const browser = page.context().browser();
  if (!browser) {
    notes.push("No browser was found to open the analysis page; canvas colors were not read and no sheet was written.");
    return { charts, notes, written: [] };
  }
  state.context = await browser.newContext();
  if (state.cancelled) {
    // Opened after the cap: the outer cleanup may have run already.
    await state.context.close().catch(() => {});
    throw new Error("cancelled");
  }
  await state.context.route("**/*", (route) => route.abort());
  const analysis = await state.context.newPage();
  await analysis.evaluate(`window.__lazuliCvd = ${cvdSource}; window.__lazuliDecode = ${DECODE};`);
  for (const [i, it] of items.entries()) {
    if (it.reading.kind !== "canvas" || !it.settled || !it.png) continue;
    guard();
    const list = await analysis.evaluate(
      async ([b64, minShare]) => window.__lazuliCvd.bucketsOf(await window.__lazuliDecode(b64), { minShare }),
      [it.png.toString("base64"), MIN_SERIES_SHARE],
    );
    charts[i].colors = { source: "pixels", list };
  }
  if (!sheet) return { charts, notes, written: [] };
  guard();
  const labels = sheetLabels(shot.map((it) => it.reading));
  const b64 = await analysis.evaluate(
    async ([pngs, labels, o]) => {
      const cvd = window.__lazuliCvd;
      const rows = [];
      for (const p of pngs) {
        const img = await window.__lazuliDecode(p);
        const h = Math.max(1, Math.round((img.height * o.tile) / img.width));
        rows.push({ img, h });
      }
      const width = o.views.length * o.tile;
      const height = rows.reduce((s, r) => s + o.rowLabel + o.tileLabel + r.h, 0);
      const cv = new OffscreenCanvas(width, height);
      const g = cv.getContext("2d");
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, width, height);
      g.textBaseline = "middle";
      let y = 0;
      rows.forEach((r, k) => {
        g.fillStyle = "#000000";
        g.font = `${o.rowLabel - 8}px sans-serif`;
        g.fillText(labels.rows[k], 4, y + o.rowLabel / 2);
        y += o.rowLabel;
        o.views.forEach((view, j) => {
          const x = j * o.tile;
          g.fillStyle = "#000000";
          g.font = `${o.tileLabel - 6}px sans-serif`;
          g.fillText(labels.tiles[j], x + 4, y + o.tileLabel / 2);
          const sim = view === "normal" ? r.img : cvd.simulateImage(r.img, view);
          const src = new OffscreenCanvas(sim.width, sim.height);
          src.getContext("2d").putImageData(new ImageData(sim.data, sim.width, sim.height), 0, 0);
          g.drawImage(src, x, y + o.tileLabel, o.tile, r.h);
        });
        y += o.tileLabel + r.h;
      });
      const bytes = new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer());
      let s = "";
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    },
    [shot.map((it) => it.png.toString("base64")), labels, { tile: TILE_PX, rowLabel: ROW_LABEL_PX, tileLabel: TILE_LABEL_PX, views: SHEET_VIEWS }],
  );
  guard();
  const file = path.join(ctx.cwd, ".lazuli", "charts", targetKey(ctx.target, ctx.cwd), `charts-${ctx.width}.png`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, Buffer.from(b64, "base64"));
  notes.push(`Charts for review: ${file}`);
  return { charts, notes, written: [file] };
}

// ChartReport = { width, charts, written, notes, elapsedMs }: charts [] on a page with no chart, null when the
// measure failed or passed its cap.
export async function measureChart(page, ctx, { capMs = CHART_CAP_MS } = {}) {
  const started = Date.now();
  const report = { width: ctx.width, charts: null, written: [], notes: [], elapsedMs: null };
  const state = { cancelled: false, context: null };
  // The work never rejects: its error is carried, so a rejection of bounded is the cap alone.
  const running = work(page, ctx, state).then((out) => ({ out }), (err) => ({ err }));
  try {
    let done;
    try {
      done = await bounded(running, capMs, "the chart measure");
    } catch {
      state.cancelled = true;
      await bounded(running, CLEANUP_CAP_MS, "the chart measure cleanup").catch(() => {});
      report.notes.push(`The chart measure did not finish within ${capMs} ms; ${notChecked(ctx.rules)}.`);
      return report;
    }
    if (done.err) {
      report.notes.push(`The chart measure failed: ${firstLine(done.err)}; ${notChecked(ctx.rules)}.`);
      return report;
    }
    report.charts = done.out.charts;
    report.written = done.out.written;
    report.notes = done.out.notes;
    return report;
  } finally {
    if (state.context) await state.context.close().catch(() => {});
    await page.evaluate(restOff()).catch(() => {});
    report.elapsedMs = Date.now() - started;
  }
}
