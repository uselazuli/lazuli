import fs from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { VIEWPORT_HEIGHT, openBrowser, openTarget } from "../browser.mjs";
import { FULL_PAGE_CAP_PX } from "./capture.mjs";
import { checkHeight } from "./check-design.mjs";
import { baselineName, signatureAt } from "./compare-designs.mjs";
import { referenceKey } from "./measure-reference.mjs";
import { cvd } from "../measure/cvd.mjs";
import { measureColor } from "../measure/color.mjs";
import { distance, storedSignature } from "../measure/signature.mjs";
import { measureLayout } from "../measure/layout.mjs";
import { measureRhythm } from "../measure/rhythm.mjs";
import { FRAME_WIDTHS } from "../options-app/decision.mjs";
import { MEASURERS } from "../measure/registry.mjs";
import { readLazuliMd } from "../project/lazuli-md.mjs";
import { applyBreaks, applyDeclarations, matchGoals, sameTarget } from "../project/match.mjs";
import { evaluate } from "../report/evaluate.mjs";
import { foreignIndex, isOptionFile, thumbPath, writeOptionsIndex } from "../report/options-sheet.mjs";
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
// A failed rule is never hidden: fails, breaks and declared moves are named next to the hints. A UR3 finding that read
// the UC9 pair names the pair it compared on the next line. A crop note, when given, follows.
// The lines of the reference the option leans on, when it names one, close the label.
export function optionLabel(layout, findings, note, screensLine, distanceLine, leanLines) {
  const f = layout.focal;
  const focal = f ? `focal ${f.selector} ${show(f.dominance, "x")} at (${show(f.x)}, ${show(f.y)})` : "focal none";
  const empty = layout.emptyShare === null ? "n/a" : `${Math.round(layout.emptyShare * 100)}%`;
  const ids = (level) => [...new Set(findings.filter((x) => x.level === level).map((x) => x.ruleId))];
  const named = [["fails", ids("fail")], ["breaks", ids("break")], ["declared", ids("declared")], ["hints", ids("hint")]]
    .filter(([, list]) => list.length)
    .map(([word, list]) => `${word} ${list.join(", ")}`);
  const pair = findings.find((x) => x.ruleId === "UR3" && x.moves?.UC9)?.moves.UC9.detail;
  return [
    `scale ${show(layout.textRatio, "x")} text, ${show(layout.areaRatio, "x")} area; empty ${empty}, spread ${show(layout.emptySpread)}; ${focal}`,
    named.length ? named.join("; ") : "no hints",
    ...(pair ? [`UR3 pair: ${pair}`] : []),
    ...(note ? [note] : []),
    ...(screensLine ? [screensLine] : []),
    ...(distanceLine ? [distanceLine] : []),
    ...(leanLines ?? []),
  ];
}

// The reference an option leans on: the first `Leans on: <name>` line in any HTML comment of the file, or null.
// Any comment, because an option made from the template keeps the template's own comment first.
async function leaningOf(file) {
  for (const comment of (await fs.readFile(file, "utf8")).matchAll(/<!--([\s\S]*?)-->/g)) {
    const name = comment[1].match(/^[ \t]*Leans on:[ \t]*(.+?)[ \t]*$/m)?.[1];
    if (name) return name;
  }
  return null;
}

// A reference name as LAZULI.md compares it: inner runs of spaces are one space, case does not count.
const sameName = (a, b) => String(a ?? "").replace(/\s+/g, " ").trim().toLowerCase() === String(b ?? "").replace(/\s+/g, " ").trim().toLowerCase();

// A path as the sheet and the page print it: as written when relative; an absolute one relative to the project
// root, or its base name when it lies outside the project, so no local folder ends up in a page that is sent on.
function shownPath(file, cwd) {
  if (!path.isAbsolute(file)) return file;
  const rel = path.relative(cwd, file);
  return rel === "" || rel.startsWith("..") || path.isAbsolute(rel) ? path.basename(file) : rel.split(path.sep).join("/");
}

// The ## References entry a name points to and its stored measurements (null when they cannot be read).
async function referenceOf(name, md, cwd) {
  const entry = md?.references.find((r) => sameName(r.name, name));
  if (!entry) return null;
  const file = entry.measured ?? `.lazuli/references/${referenceKey(entry.name)}.json`;
  try {
    return { name: entry.name, file, data: JSON.parse(await fs.readFile(path.resolve(cwd, file), "utf8")) };
  } catch {
    return { name: entry.name, file: shownPath(file, cwd), data: null };
  }
}

const rgbOf = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const isHex = (hex) => /^#[0-9a-f]{6}$/i.test(hex ?? "");

// The share, in percent to one decimal, of the first view's color entries within maxDeltaE (Delta E 1976, as GR10
// reads it) of any reference color. A reading: no cutoff, so no hint.
function paletteOverlap(area, palette, maxDeltaE) {
  const refs = palette.filter((p) => isHex(p.hex)).map((p) => rgbOf(p.hex));
  let covered = 0;
  for (const a of area.filter((x) => isHex(x.hex))) {
    const rgb = rgbOf(a.hex);
    if (refs.some((r) => cvd.deltaE(rgb, r) <= maxDeltaE)) covered += Number.isFinite(a.share) ? a.share : a.pct / 100;
  }
  return Math.round(covered * 1000) / 10;
}

// The label line of a thumbnail that shows more than the first view; null for one screen.
export const screensNote = (screens, height) =>
  screens > 1 ? `thumbnail shows ${screens} screens of ${height} px; measures read the first view` : null;

// Why the earlier measures at a width were dropped: the option files changed, or only the height did.
export const droppedLine = (r, w) =>
  r.droppedReason === "height"
    ? `The earlier measures at ${w} px were read at ${r.droppedHeight} px, not ${r.height} px; they were dropped.`
    : `Option files changed since the last run; the earlier measures at ${w} px were dropped.`;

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

// The option files of the folder; a baseline kept in the folder is not an option (as compare-designs --options), and
// neither is index.html, the page this command writes there.
async function optionFiles(folder, baseline, cwd) {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new OptionsInputError(`Options folder not found: ${folder}`);
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const foreign = await foreignIndex(folder, entries);
  if (foreign) throw new OptionsInputError(foreign);
  const files = entries
    .filter((e) => e.isFile() && isOptionFile(e.name))
    .map((e) => e.name)
    .sort()
    .filter((name) => !baseline || !sameTarget(path.join(folder, name), baseline, cwd));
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

// The first `screens` viewport heights of the page, cut at the page end.
async function screensClip(page, width, height, screens) {
  const pageHeight = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, innerHeight));
  return { x: 0, y: 0, width, height: Math.min(pageHeight, screens * height) };
}

// Renders and measures the option files of a folder and writes one contact sheet per width, and index.html, a page
// with every option (embed: the thumbnails inside the page, so the one file can be sent).
// Measures of widths rendered in an earlier run are kept when the option files are the same ones, and dropped otherwise.
// The CLI renders and measures; choosing is the agent's or the person's job.
// frames (render-options --wait): every option is also rendered at 1440, 768 and 390, and options.json gets per option
// its frames ({ <width>: { light, dark, darkSame, note, lines } }, paths relative to the folder; dark is the light
// picture when the option does not change in the dark scheme) and its sections at 1440 from the rhythm reading
// ([{ index, selector, top, height }]), which the options app shows and combines by.
export async function renderOptions({ folder: given, widths: asked = [1440], height = VIEWPORT_HEIGHT, screens = 1, cwd = process.cwd(), browser: givenBrowser, rules: givenRules, baseline, embed = false, frames = false }) {
  const widths = frames ? [...new Set([...asked, ...FRAME_WIDTHS])] : asked;
  checkHeight(height);
  if (!Number.isInteger(screens) || screens < 1) throw new OptionsInputError("--screens needs a whole number of 1 or more.");
  if (screens * height > FULL_PAGE_CAP_PX) throw new OptionsInputError(`--screens ${screens} at ${height} px is taller than ${FULL_PAGE_CAP_PX} px.`);
  const folder = path.resolve(cwd, given);
  const files = await optionFiles(folder, baseline, cwd);
  const all = givenRules ?? (await loadKit({ dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR], projectDir: path.join(cwd, ".lazuli", "rules") })).rules;
  const rules = all.filter((r) => typeof r.measure === "string" && r.measure.startsWith("layout."));
  // The breaks and declared moves of LAZULI.md apply to each option file through the goals that cover it (an options goal's glob).
  const md = await readLazuliMd(cwd);
  const knownIds = new Set(all.map((r) => r.id));
  const declared = (findings, file) => {
    if (!md) return findings;
    const goals = matchGoals(md, file, cwd);
    return applyDeclarations(applyBreaks(findings, md.breaks, goals, all, knownIds, file, cwd).findings, md, goals, all, file, cwd).findings;
  };

  const jsonPath = path.join(folder, "options.json");
  const prev = await readEarlier(jsonPath);
  const prevWidths = prev ? [...new Set(Object.values(prev.options).flatMap((o) => Object.keys(o.measures ?? {})).map(Number))] : [];
  // An options.json written before heights were recorded was rendered at the default height.
  const filesMatch = prev !== null && prev.options.length === files.length && prev.options.every((o, i) => o.file === files[i]);
  const prevHeight = prev?.height ?? VIEWPORT_HEIGHT;
  const sameFiles = filesMatch && prevHeight === height;
  const earlier = prevWidths.filter((w) => !widths.includes(w));
  const kept = sameFiles ? earlier : [];
  const dropped = prev && !sameFiles ? earlier : [];
  const droppedWhy = dropped.length === 0 ? {} : filesMatch ? { droppedReason: "height", droppedHeight: prevHeight } : { droppedReason: "files" };
  // The screens each width was rendered with: a kept width keeps its own (a 1.0.1 file holds one value for all).
  const screensAt = {};
  for (const w of kept) screensAt[String(w)] = prev.screensAt?.[String(w)] ?? prev.screens ?? 1;
  for (const w of widths) screensAt[String(w)] = screens;

  const thumbs = path.join(folder, "thumbs");
  await fs.mkdir(thumbs, { recursive: true });
  const options = files.map((file, i) => {
    const old = sameFiles ? prev.options[i] : null;
    const option = { file, measures: {}, findings: [], notes: {}, dark: {}, leansOn: null };
    for (const w of kept) {
      if (old.measures?.[String(w)]) option.measures[String(w)] = old.measures[String(w)];
      if (old.notes?.[String(w)]) option.notes[String(w)] = old.notes[String(w)];
      if (old.dark?.[String(w)]) option.dark[String(w)] = old.dark[String(w)];
      option.findings.push(...(old.findings ?? []).filter((f) => f.width === w));
    }
    return option;
  });
  // The reference each option leans on, read once; GR10's maxDeltaE comes from the rule data.
  const leaning = new Map();
  for (const option of options) {
    const name = await leaningOf(path.join(folder, option.file));
    if (name !== null) leaning.set(option.file, { name, reference: await referenceOf(name, md, cwd) });
  }
  let maxDeltaE;
  if (leaning.size > 0) {
    const gr10 = all.find((r) => r.id === "GR10") ?? (givenRules ? (await loadKit({ dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR] })).rules.find((r) => r.id === "GR10") : undefined);
    maxDeltaE = gr10?.threshold?.maxDeltaE;
  }
  const baselineSigs = new Map();
  const pngs = new Map();
  const sheets = {};
  // A kept sheet whose file is gone is dropped from sheets and named, so the width can be run again.
  const missingSheets = [];
  for (const w of kept) {
    const file = prev.sheets?.[String(w)];
    if (!file) continue;
    if (existsSync(file)) sheets[String(w)] = file;
    else missingSheets.push(w);
  }
  const browser = givenBrowser ?? (await openBrowser());
  try {
    for (const option of options) {
      const name = path.basename(option.file, path.extname(option.file));
      for (const width of widths) {
        const file = path.join(folder, option.file);
        const page = await openTarget(browser, file, width, { cwd, height });
        try {
          const layout = await measureLayout(page, { options: true });
          if ((await canvasWidth(page)) > width) option.notes[String(width)] = cropNote(width);
          const png = screens === 1 ? await page.screenshot() : await page.screenshot({ fullPage: true, clip: await screensClip(page, width, height, screens) });
          await fs.writeFile(path.join(thumbs, `${name}-${width}.png`), png);
          pngs.set(`${option.file}|${width}`, png);
          option.measures[String(width)] = layout;
          let sig;
          const ownSig = async () => (sig ??= await signatureAt(browser, file, width, cwd, height));
          if (baseline) {
            // The baseline is read once per width, not once per option.
            if (!baselineSigs.has(width)) baselineSigs.set(width, await signatureAt(browser, baseline, width, cwd, height));
            const d = distance(await ownSig(), baselineSigs.get(width));
            (option.distances ??= {})[String(width)] = `structure distance ${d.value} from ${baselineName(baseline)} (H1)`;
          }
          const lean = leaning.get(option.file);
          if (lean) {
            const w = String(width);
            if (!option.leansOn) {
              option.leansOn = { name: lean.reference?.name ?? lean.name, distance: {}, paletteOverlap: {} };
              // The label text per width, for the sheet and the CLI; not enumerable, so options.json keeps the readings only.
              Object.defineProperty(option.leansOn, "lines", { value: {}, enumerable: false });
            }
            option.leansOn.distance[w] = null;
            option.leansOn.paletteOverlap[w] = null;
            const ref = lean.reference;
            if (!ref) {
              option.leansOn.lines[w] = [`Leans on "${lean.name}", which is not under ## References.`];
            } else if (!ref.data) {
              option.leansOn.lines[w] = [`Leans on: ${ref.name}`, `the measurements of ${ref.name} in ${ref.file} could not be read`];
            } else {
              const lines = [`Leans on: ${ref.name}`];
              const reading = ref.data.widths?.[w];
              if (!reading) {
                lines.push(`no page reading of ${ref.name} at ${width} px`);
              } else if (!reading.signature) {
                lines.push(`no structure reading of ${ref.name} at ${width} px`);
              } else {
                // The compare-designs reading itself, on the signature measure-reference stored.
                const d = distance(await ownSig(), storedSignature(reading.signature));
                option.leansOn.distance[w] = d.value;
                const read = Number.isFinite(ref.data.height) && ref.data.height !== height ? `; ${ref.name} was read ${ref.data.height} px tall, this sheet ${height} px` : "";
                lines.push(`structure distance ${d.value} from ${ref.name} (H1)${read}`);
              }
              // A page keeps a palette per width; an image of the moodboard keeps one.
              const palette = (ref.data.widths ? reading?.palette : ref.data.palette) ?? [];
              if (palette.some((p) => isHex(p.hex))) {
                if (Number.isFinite(maxDeltaE)) {
                  const pct = paletteOverlap((await measureColor(page, {})).area ?? [], palette, maxDeltaE);
                  option.leansOn.paletteOverlap[w] = pct;
                  lines.push(`palette overlap ${pct}% of the first-view colors within Delta E ${maxDeltaE} of ${ref.name}`);
                } else {
                  lines.push(`palette overlap not read: GR10 has no maxDeltaE in the rules`);
                }
              }
              option.leansOn.lines[w] = lines;
            }
          }
          option.findings.push(...declared(evaluate(rules, [{ width, layout }], MEASURERS), file));
          // The dark thumbnail: the same file with the dark scheme emulated, last, so every reading above is the light one.
          // It is kept only when it differs from a light shot taken with the same settings just before (animations
          // stopped in both, so a moving part does not count as a dark version); otherwise the page says "same in dark".
          const still = async () => (screens === 1 ? page.screenshot({ animations: "disabled" }) : page.screenshot({ fullPage: true, animations: "disabled", clip: await screensClip(page, width, height, screens) }));
          const lightStill = await still();
          await page.emulateMedia({ colorScheme: "dark" });
          const darkPng = await still();
          const darkFile = thumbPath(folder, option.file, width, "dark");
          option.dark[String(width)] = darkPng.equals(lightStill) ? "same" : "differs";
          if (option.dark[String(width)] === "differs") await fs.writeFile(darkFile, darkPng);
          else await fs.rm(darkFile, { force: true });
          if (frames) {
            const rel = (p) => path.relative(folder, p).split(path.sep).join("/");
            const light = rel(thumbPath(folder, option.file, width));
            const darkSame = option.dark[String(width)] === "same";
            (option.frames ??= {})[String(width)] = { light, dark: darkSame ? light : rel(darkFile), darkSame, note: option.notes[String(width)] ?? null };
            // The sections the options app combines by: the rhythm reading's sections at 1440, read in the light scheme.
            if (width === 1440) {
              await page.emulateMedia({ colorScheme: "light" });
              option.sections = (await measureRhythm(page, { options: true })).sections.map((s, index) => ({ index, selector: s.selector, top: s.top, height: s.height }));
            }
          }
        } finally {
          await page.context().close();
        }
      }
    }
    // Each frame carries the label lines of its width, so the options app shows what the sheet shows.
    for (const o of options) {
      for (const [w, frame] of Object.entries(o.frames ?? {})) {
        frame.lines = optionLabel(o.measures[w], o.findings.filter((f) => f.width === Number(w)), o.notes[w], screensNote(screens, height), o.distances?.[w], o.leansOn?.lines?.[w]);
      }
    }
    for (const width of widths) {
      const cells = options.map((o) => ({
        file: o.file,
        png: pngs.get(`${o.file}|${width}`),
        lines: optionLabel(o.measures[String(width)], o.findings.filter((f) => f.width === width), o.notes[String(width)], screensNote(screens, height), o.distances?.[String(width)], o.leansOn?.lines?.[String(width)]),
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
  // The page of the folder: every option with its thumbnails and the same label lines as the sheets.
  const index = await writeOptionsIndex({
    folder,
    widths: allWidths,
    height,
    embed,
    cwd,
    options: options.map((o) => ({
      file: o.file,
      dark: o.dark,
      lines: Object.fromEntries(
        allWidths
          .filter((w) => o.measures[String(w)])
          .map((w) => [w, optionLabel(o.measures[String(w)], o.findings.filter((f) => f.width === w), o.notes[String(w)], screensNote(screensAt[String(w)] ?? screens, height), o.distances?.[String(w)], o.leansOn?.lines?.[String(w)])]),
      ),
    })),
  });
  const result = { folder, widths: allWidths, height, screens, screensAt, ...(baseline ? { baselineHeight: height } : {}), kept, dropped, ...droppedWhy, missingSheets, options, sheets, index, jsonPath };
  await fs.writeFile(jsonPath, JSON.stringify(result, null, 2));
  return result;
}
