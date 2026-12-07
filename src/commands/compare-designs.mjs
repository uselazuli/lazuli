import fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { openBrowser, openTarget, resolveTarget } from "../browser.mjs";
import { checkHeight } from "./check-design.mjs";
import { measureLayout } from "../measure/layout.mjs";
import { measureRhythm } from "../measure/rhythm.mjs";
import { distance, signatureOf } from "../measure/signature.mjs";
import { sameTarget } from "../project/match.mjs";
import { foreignIndex, isOptionFile } from "../report/options-sheet.mjs";

// Listing limit, not a rule: how many of the most different components the text names per width.
const TOP_PARTS = 3;

export const H1_LINE = 'This is hypothesis H1 (ui): it is not yet validated that this structure distance tracks what people call "looks different".';
// Carried by the text output, --json and compare.json, so the number never travels without it.
export const COMPARE_NOTE = 'Hypothesis H1 (ui): a measurement, not a verdict. No cutoff says what structure distance is "different enough".';
// Printed after the value of a compare and after the per-option lines of --options, so the number never travels without what it reads.
export const STRUCTURE_READS = "It reads layout structure only: sections (height, density, scale), section count, centering, uniform grid, text and area scale, empty space and the focal point. It does not read color, typefaces, images or texture, so it does not rank how different the options look.";

export class CompareInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "CompareInputError";
    this.code = "COMPARE_INPUT";
  }
}

const round = (n) => Math.round(n * 100) / 100;

export async function signatureAt(browser, target, width, cwd, height) {
  const page = await openTarget(browser, target, width, { cwd, ...(height === undefined ? {} : { height }) });
  try {
    const layout = await measureLayout(page);
    const rhythm = await measureRhythm(page, {});
    return signatureOf(layout, rhythm);
  } finally {
    await page.context().close();
  }
}

// Structure distance of a page from a baseline made without the kit for the same brief, per width.
// It measures; it gives no verdict, because no cutoff for "different enough" exists yet (H1).
export async function compareDesigns({ target, baseline, widths = [1440, 390], cwd = process.cwd(), out = path.join(".lazuli", "compare.json"), browser: givenBrowser }) {
  if (typeof baseline !== "string" || baseline.trim() === "") {
    throw new CompareInputError("compare-designs needs a baseline: a page made without the kit for the same brief.");
  }
  // Both checks run before any browser starts.
  resolveTarget(target, cwd);
  resolveTarget(baseline, cwd);
  if (sameTarget(target, baseline, cwd)) {
    throw new CompareInputError("The baseline is the same page as the target; compare against a page made without the kit for the same brief.");
  }

  const perWidth = [];
  const browser = givenBrowser ?? (await openBrowser());
  try {
    for (const width of widths) {
      const a = await signatureAt(browser, target, width, cwd);
      const b = await signatureAt(browser, baseline, width, cwd);
      const d = distance(a, b);
      perWidth.push({ width, value: d.value, components: d.components });
    }
  } finally {
    if (!givenBrowser) await browser.close();
  }

  const file = path.resolve(cwd, out);
  const result = { target, baseline, widths: perWidth, value: round(perWidth.reduce((s, w) => s + w.value, 0) / perWidth.length), path: file, note: COMPARE_NOTE };
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(result, null, 2));
  return result;
}

const shown = (name, v) => {
  if (name === "sections") return `${v.length} section${v.length === 1 ? "" : "s"}`;
  if (v === null || v === undefined) return "n/a";
  if (typeof v === "object") return `(${v.x}, ${v.y})`;
  return String(v);
};

// Per width the value and the components that differ most (ties in component order), then the H1 caveat.
export function formatCompare(r) {
  const lines = [`Target: ${r.target}`, `Baseline: ${r.baseline}`];
  for (const w of r.widths) {
    if (w.components.every((c) => c.diff === 0)) {
      lines.push(`At ${w.width} px: ${w.value}; the structures match.`);
      continue;
    }
    const top = w.components
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.diff > 0)
      .sort((x, y) => y.c.diff - x.c.diff || x.i - y.i)
      .slice(0, TOP_PARTS)
      .map(({ c }) => `${c.name} ${c.diff} (target ${shown(c.name, c.a)}, baseline ${shown(c.name, c.b)})`);
    lines.push(`At ${w.width} px: ${w.value}; differs most in ${top.join("; ")}`);
  }
  lines.push(`Structure distance from default: ${r.value} (0 is the same structure, 1 shares nothing). ${H1_LINE}`);
  lines.push(STRUCTURE_READS);
  lines.push(COMPARE_NOTE);
  lines.push(`Measures: ${r.path}`);
  return lines.join("\n");
}

// The name a baseline goes by in a label: its file name, or the URL as given.
export const baselineName = (baseline) => (/^https?:\/\//i.test(baseline.trim()) ? baseline.trim() : path.basename(baseline.trim()));

// A folder of options placed from low to high structure distance against one baseline, per width (1440 by default, like render-options: an option is one canvas).
// Give it the same widths and height render-options used, so each option is read at its own canvas.
// The baseline is read once per width; ties keep file order. Like compareDesigns, it measures and gives no verdict (H1).
export async function compareOptions({ folder: given, baseline, widths = [1440], height, cwd = process.cwd(), out = path.join(".lazuli", "compare.json"), browser: givenBrowser }) {
  if (typeof baseline !== "string" || baseline.trim() === "") {
    throw new CompareInputError("compare-designs needs a baseline: a page made without the kit for the same brief.");
  }
  checkHeight(height);
  const folder = path.resolve(cwd, given);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new CompareInputError(`Options folder not found: ${folder}`);
  resolveTarget(baseline, cwd);
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const foreign = await foreignIndex(folder, entries);
  if (foreign) throw new CompareInputError(foreign);
  const files = entries
    .filter((e) => e.isFile() && isOptionFile(e.name))
    .map((e) => e.name)
    .sort()
    .filter((name) => !sameTarget(path.join(folder, name), baseline, cwd));
  if (files.length === 0) throw new CompareInputError(`No .html option file in ${folder}.`);

  const options = files.map((file) => ({ file, value: 0, widths: [] }));
  const browser = givenBrowser ?? (await openBrowser());
  try {
    for (const width of widths) {
      const b = await signatureAt(browser, baseline, width, cwd, height);
      for (const option of options) {
        const a = await signatureAt(browser, path.join(folder, option.file), width, cwd, height);
        const d = distance(a, b);
        option.widths.push({ width, value: d.value, components: d.components });
      }
    }
  } finally {
    if (!givenBrowser) await browser.close();
  }
  for (const option of options) option.value = round(option.widths.reduce((s, w) => s + w.value, 0) / option.widths.length);
  const order = options
    .map((o, i) => ({ o, i }))
    .sort((x, y) => x.o.value - y.o.value || x.i - y.i)
    .map(({ o }) => o.file);

  const file = path.resolve(cwd, out);
  const result = { baseline, options, order, widths, ...(height === undefined ? {} : { height }), path: file, note: COMPARE_NOTE };
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(result, null, 2));
  return result;
}

// Each option in file order with its value, then the low-to-high line, the H1 caveat and the measures path.
export function formatCompareOptions(r) {
  const value = (file) => r.options.find((o) => o.file === file).value;
  const lines = [`Baseline: ${r.baseline}`];
  for (const o of r.options) lines.push(`${o.file}: ${o.value}`);
  lines.push(`Structure distance, low to high: ${r.order.map((f) => `${f} ${value(f)}`).join(", ")}`);
  lines.push(`Structure distance from the baseline: 0 is the same structure, 1 shares nothing. ${H1_LINE}`);
  lines.push(STRUCTURE_READS);
  lines.push(r.note ?? COMPARE_NOTE);
  lines.push(`Measures: ${r.path}`);
  return lines.join("\n");
}
