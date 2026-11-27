import fs from "node:fs/promises";
import path from "node:path";
import { openBrowser, openTarget, resolveTarget } from "../browser.mjs";
import { measureLayout } from "../measure/layout.mjs";
import { measureRhythm } from "../measure/rhythm.mjs";
import { distance, signatureOf } from "../measure/signature.mjs";
import { sameTarget } from "../project/match.mjs";

// Listing limit, not a rule: how many of the most different components the text names per width.
const TOP_PARTS = 3;

export const H1_LINE = 'This is hypothesis H1 (ui): it is not yet validated that this distance tracks what people call "looks different".';
// Carried by the text output, --json and compare.json, so the number never travels without it.
export const COMPARE_NOTE = 'Hypothesis H1 (ui): a measurement, not a verdict. No cutoff says what distance is "different enough".';

export class CompareInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "CompareInputError";
    this.code = "COMPARE_INPUT";
  }
}

const round = (n) => Math.round(n * 100) / 100;

async function signatureAt(browser, target, width, cwd) {
  const page = await openTarget(browser, target, width, { cwd });
  try {
    const layout = await measureLayout(page);
    const rhythm = await measureRhythm(page, {});
    return signatureOf(layout, rhythm);
  } finally {
    await page.context().close();
  }
}

// Structural distance of a page from a baseline made without the kit for the same brief, per width.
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
  lines.push(`Distance from default: ${r.value} (0 is the same structure, 1 shares nothing). ${H1_LINE}`);
  lines.push(COMPARE_NOTE);
  lines.push(`Measures: ${r.path}`);
  return lines.join("\n");
}
