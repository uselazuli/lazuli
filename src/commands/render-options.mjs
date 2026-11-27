import fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { openBrowser, openTarget } from "../browser.mjs";
import { measureLayout } from "../measure/layout.mjs";
import { MEASURERS } from "../measure/registry.mjs";
import { evaluate } from "../report/evaluate.mjs";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";

// show-options asks for 6 to 9 alternatives.
const MIN_OPTIONS = 6;
const MAX_OPTIONS = 9;
// Contact sheet layout, not a rule: the sheet page width in px and thumbnails per row.
const SHEET_PX = 1440;
const PER_ROW = 3;

export class OptionsInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "OptionsInputError";
    this.code = "OPTIONS_INPUT";
  }
}

const show = (v, unit = "") => (v === null || v === undefined ? "n/a" : `${v}${unit}`);

// One line under a thumbnail: the measures the agent reads to name scale, empty space, focal point and tension.
// The sheet gives no ranking and no combined score.
// A failed rule is never hidden: fails and breaks are named next to the hints. A crop note, when given, is a third line.
export function optionLabel(layout, findings, note) {
  const f = layout.focal;
  const focal = f ? `focal ${f.selector} ${show(f.dominance, "x")} at (${show(f.x)}, ${show(f.y)})` : "focal none";
  const empty = layout.emptyShare === null ? "n/a" : `${Math.round(layout.emptyShare * 100)}%`;
  const ids = (level) => [...new Set(findings.filter((x) => x.level === level).map((x) => x.ruleId))];
  const named = [["fails", ids("fail")], ["breaks", ids("break")], ["hints", ids("hint")]]
    .filter(([, list]) => list.length)
    .map(([word, list]) => `${word} ${list.join(", ")}`);
  return [
    `scale ${show(layout.textRatio, "x")} text, ${show(layout.areaRatio, "x")} area; empty ${empty}, spread ${show(layout.emptySpread)}; ${focal}`,
    named.length ? named.join("; ") : "no hints",
    ...(note ? [note] : []),
  ];
}

// The option canvas has its own width; rendered narrower, the view is a crop of it.
export const cropNote = (width) => `The option is wider than ${width} px; this view is a crop and its bleeds are not meaningful.`;
// The canvas is the body or html box, not the scroll width: a block that bleeds on purpose does not widen it.
const canvasWidth = (page) =>
  page.evaluate(() => Math.max(document.body ? document.body.getBoundingClientRect().width : 0, document.documentElement.getBoundingClientRect().width));

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function sheetHtml(width, cells) {
  const items = cells
    .map((c) => `<figure><img src="data:image/png;base64,${c.png.toString("base64")}" alt=""><figcaption><b>${escape(c.file)}</b>${c.lines.map((l) => `<span>${escape(l)}</span>`).join("")}</figcaption></figure>`)
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html, body { margin: 0; background: #fff; color: #111; }
body { font: 14px/1.4 monospace; padding: 24px; }
h1 { font-size: 16px; margin: 0 0 16px; }
main { display: grid; grid-template-columns: repeat(${PER_ROW}, 1fr); gap: 24px; }
figure { margin: 0; }
img { display: block; width: 100%; border: 1px solid #ccc; }
figcaption { margin-top: 8px; display: flex; flex-direction: column; gap: 2px; }
</style></head><body><h1>Options at ${width} px, in file order (no ranking)</h1><main>${items}</main></body></html>`;
}

async function optionFiles(folder) {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new OptionsInputError(`Options folder not found: ${folder}`);
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && /\.html$/i.test(e.name)).map((e) => e.name).sort();
  if (files.length < MIN_OPTIONS || files.length > MAX_OPTIONS) {
    throw new OptionsInputError(`Found ${files.length} option files in ${folder}; show-options needs ${MIN_OPTIONS} to ${MAX_OPTIONS}.`);
  }
  return files;
}

// The earlier options.json of the folder, or null when there is none or it cannot be read.
async function readEarlier(jsonPath) {
  try {
    const prev = JSON.parse(await fs.readFile(jsonPath, "utf8"));
    return Array.isArray(prev?.options) && prev.options.every((o) => typeof o?.file === "string") ? prev : null;
  } catch {
    return null;
  }
}

// Renders and measures the option files of a folder and writes one contact sheet per width.
// Measures of widths rendered in an earlier run are kept when the option files are the same ones, and dropped otherwise.
// The CLI renders and measures; choosing is the agent's or the person's job.
export async function renderOptions({ folder: given, widths = [1440], cwd = process.cwd(), browser: givenBrowser, rules: givenRules }) {
  const folder = path.resolve(cwd, given);
  const files = await optionFiles(folder);
  const all = givenRules ?? (await loadKit({ dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR], projectDir: path.join(cwd, ".lazuli", "rules") })).rules;
  const rules = all.filter((r) => typeof r.measure === "string" && r.measure.startsWith("layout."));

  const jsonPath = path.join(folder, "options.json");
  const prev = await readEarlier(jsonPath);
  const prevWidths = prev ? [...new Set(Object.values(prev.options).flatMap((o) => Object.keys(o.measures ?? {})).map(Number))] : [];
  const sameFiles = prev !== null && prev.options.length === files.length && prev.options.every((o, i) => o.file === files[i]);
  const earlier = prevWidths.filter((w) => !widths.includes(w));
  const kept = sameFiles ? earlier : [];
  const dropped = prev && !sameFiles ? earlier : [];

  const thumbs = path.join(folder, "thumbs");
  await fs.mkdir(thumbs, { recursive: true });
  const options = files.map((file, i) => {
    const old = sameFiles ? prev.options[i] : null;
    const option = { file, measures: {}, findings: [], notes: {} };
    for (const w of kept) {
      if (old.measures?.[String(w)]) option.measures[String(w)] = old.measures[String(w)];
      if (old.notes?.[String(w)]) option.notes[String(w)] = old.notes[String(w)];
      option.findings.push(...(old.findings ?? []).filter((f) => f.width === w));
    }
    return option;
  });
  const pngs = new Map();
  const sheets = {};
  for (const w of kept) if (prev.sheets?.[String(w)]) sheets[String(w)] = prev.sheets[String(w)];
  const browser = givenBrowser ?? (await openBrowser());
  try {
    for (const option of options) {
      const name = path.basename(option.file, path.extname(option.file));
      for (const width of widths) {
        const page = await openTarget(browser, path.join(folder, option.file), width, { cwd });
        try {
          const layout = await measureLayout(page, { options: true });
          if ((await canvasWidth(page)) > width) option.notes[String(width)] = cropNote(width);
          const png = await page.screenshot();
          await fs.writeFile(path.join(thumbs, `${name}-${width}.png`), png);
          pngs.set(`${option.file}|${width}`, png);
          option.measures[String(width)] = layout;
          option.findings.push(...evaluate(rules, [{ width, layout }], MEASURERS));
        } finally {
          await page.context().close();
        }
      }
    }
    for (const width of widths) {
      const cells = options.map((o) => ({
        file: o.file,
        png: pngs.get(`${o.file}|${width}`),
        lines: optionLabel(o.measures[String(width)], o.findings.filter((f) => f.width === width), o.notes[String(width)]),
      }));
      const context = await browser.newContext({ viewport: { width: SHEET_PX, height: 900 } });
      try {
        const page = await context.newPage();
        await page.setContent(sheetHtml(width, cells), { waitUntil: "load" });
        const file = path.join(folder, `sheet-${width}.png`);
        await page.screenshot({ path: file, fullPage: true });
        sheets[String(width)] = file;
      } finally {
        await context.close();
      }
    }
  } finally {
    if (!givenBrowser) await browser.close();
  }

  const allWidths = [...new Set([...(sameFiles ? prevWidths : []), ...widths])];
  const result = { folder, widths: allWidths, kept, dropped, options, sheets, jsonPath };
  await fs.writeFile(jsonPath, JSON.stringify(result, null, 2));
  return result;
}
