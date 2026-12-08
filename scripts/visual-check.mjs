#!/usr/bin/env node
// check-design on every element and section in more looks and widths than npm test runs: each element in its
// default form on Swiss, Studio and Circuit and in every other form on Swiss, and each section in every layout on
// Atelier and Brut, light and dark, each page at 1440, 768 and 390 px. Each page holds the item alone, in the
// synthetic Brand. The motion area runs once per moving element (its default on Swiss, light); it makes its own
// reduced-motion pass. The other pages leave it out. Prints one row per page and exits 1 on any fail, any norm left unchecked,
// or a hint the item does not list under expected.hint. It runs outside npm test.
// --hints reads, for the sections only, what npm test leaves to it: each layout that lists hints of its own on Atelier
// and Brut, light and dark, at the three widths, failing on a hint it does not list and on a listed hint that shows on
// none of those pages; each section's fixture pages (light, dark and pt-BR, in tests/fixtures/components) at the three
// widths, failing on a fail, a hint it does not list, a long text case that does not pass, and a listed hint that shows
// on none of them nor on the section's variant pages at any of its widths (npm test reads the default pages at 1440
// only; a section's hints apply to its variant pages too); and the main action of offer
// and cta outweighing the heading under every preset, light and dark, at the three widths.
//   node scripts/visual-check.mjs [--hints] [--lot <C-H>] [--only <id>,<id>] [--components <dir>] [--out <dir>]
// --out keeps the pages and reports (a temporary folder otherwise, removed at the end).
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openBrowser } from "../src/browser.mjs";
import { checkDesign } from "../src/commands/check-design.mjs";
import { KIT_RULES_DIR, loadKit } from "../src/rules/load.mjs";
import { unlistedHints, unshownHints } from "../src/components/load.mjs";
import { kitLook } from "../src/look/load.mjs";
import { measureWeight } from "../src/measure/weight.mjs";
import { itemElements, itemScripts, layoutsOf } from "../src/commands/show-catalog.mjs";
import { ELEMENT_LOOKS, LOTS, SCHEMES, barePage, copyFonts, lazuliMdFor, loadItems, lotItems, onlyItems, presetLook } from "./look-pages.mjs";

const WIDTHS = [1440, 768, 390];
const SECTION_CHECK_LOOKS = ["Atelier", "Brut"];
const FIXTURE_DIR = fileURLToPath(new URL("../tests/fixtures/components/", import.meta.url));

// The one width npm test reads a section's fixture pages at.
export const FIXTURE_WIDTH = 1440;

// A section with motion in its CSS or markup runs with the motion area on (reduced motion included); others leave it out.
const MOTION = /\b(transition|animation)(-[a-z-]+)?\s*:|@keyframes/i;
export const hasMotion = (p) => [p.css, p.html, ...p.variants.flatMap((v) => [v.css, v.html ?? ""])].some((t) => MOTION.test(t));
export const areasFor = (p, areas) => (hasMotion(p) ? areas : areas.filter((a) => a !== "motion"));

// The pages to check, in order: { item, form | layout, look, scheme, motion }.
export function checkPlan({ elements, pieces }) {
  const plan = [];
  for (const e of elements) {
    const first = e.forms[0].id;
    for (const look of ELEMENT_LOOKS) {
      for (const scheme of SCHEMES) plan.push({ item: e, form: first, look, scheme, motion: e.motion && look === "Swiss" && scheme === "light" });
    }
    for (const form of e.forms.slice(1)) {
      for (const scheme of SCHEMES) plan.push({ item: e, form: form.id, look: "Swiss", scheme, motion: false });
    }
  }
  for (const p of pieces) {
    for (const layout of layoutsOf(p)) {
      for (const look of SECTION_CHECK_LOOKS) {
        for (const scheme of SCHEMES) plan.push({ item: p, layout: layout.id, look, scheme, motion: false });
      }
    }
  }
  return plan;
}

// The pages of --hints: each section layout that lists hints of its own, on Atelier and Brut, light and dark.
export function hintPlan({ pieces }) {
  const plan = [];
  for (const p of pieces) {
    for (const layout of (p.layouts ?? []).filter((l) => l.expected?.hint?.length)) {
      for (const look of SECTION_CHECK_LOOKS) {
        for (const scheme of SCHEMES) plan.push({ item: p, layout: layout.id, look, scheme, motion: false });
      }
    }
  }
  return plan;
}

// The fixture pages of --hints: light, dark and pt-BR of each section that has (has tells, by file name), then the
// light and dark page of each break variant. A section's hints apply to its variant pages too, so a variant page
// is read for which listed hints show (variantPage); its findings are judged by components-check, which reads it at
// the three widths.
export function fixturePlan({ pieces }, has = () => true) {
  const plan = [];
  for (const p of pieces) {
    for (const [fixture, scheme] of [[`${p.id}.html`, "light"], [`${p.id}.dark.html`, "dark"], [`${p.id}.pt.html`, "light, pt-BR"]]) {
      if (has(fixture)) plan.push({ item: p, fixture, look: "fixture", scheme, motion: hasMotion(p) });
    }
    for (const v of p.variants ?? []) {
      for (const [fixture, scheme] of [[`${p.id}--${v.id}.html`, "light"], [`${p.id}--${v.id}.dark.html`, "dark"]]) {
        if (has(fixture)) plan.push({ item: p, fixture, look: "fixture", scheme, motion: hasMotion(p), variantPage: true });
      }
    }
  }
  return plan;
}

// One failed row per section with a listed hint that shows on none of its fixture pages (variant pages included) at
// any of its widths, given each page's step and findings. npm test reads the default pages at 1440 only, where a hint
// listed for other widths, or a first-view hint that moves with the copy and the width, need not show.
export function fixtureNeverShown(pages) {
  const byItem = new Map();
  for (const { step, findings } of pages.filter((x) => x.step.fixture)) {
    if (!byItem.has(step.item.id)) byItem.set(step.item.id, { step, findings: [] });
    byItem.get(step.item.id).findings.push(...findings);
  }
  const rows = [];
  for (const { step, findings } of byItem.values()) {
    const unseen = unshownHints(step.item.expected.hint, findings);
    if (unseen.length === 0) continue;
    const at = (h) => (h.widths ? ` at ${h.widths.join(" or ")}` : "");
    rows.push({ item: step.item.id, variant: "fixture pages", look: "fixture", scheme: "light, dark, pt-BR and variants", ok: false, detail: unseen.map((h) => `listed hint ${h.rule}${at(h)} shows on none of these pages`) });
  }
  return rows;
}

// One failed row per layout of a --hints plan whose listed hints show on none of its pages, given each page's step
// and findings.
export function neverShown(pages) {
  const byLayout = new Map();
  for (const { step, findings } of pages.filter((x) => !x.step.fixture)) {
    const key = `${step.item.id} ${step.layout}`;
    if (!byLayout.has(key)) byLayout.set(key, { step, findings: [] });
    byLayout.get(key).findings.push(...findings);
  }
  const rows = [];
  for (const { step, findings } of byLayout.values()) {
    const listed = step.item.layouts.find((l) => l.id === step.layout).expected.hint;
    const unseen = unshownHints(listed, findings);
    if (unseen.length === 0) continue;
    const at = (h) => (h.widths ? ` at ${h.widths.join(" or ")}` : "");
    rows.push({ item: step.item.id, variant: step.layout, look: SECTION_CHECK_LOOKS.join(" and "), scheme: SCHEMES.join(" and "), ok: false, detail: unseen.map((h) => `listed hint ${h.rule}${at(h)} shows on none of these pages`) });
  }
  return rows;
}

// The sections whose main action outweighs their heading in the blur test (RV9) on the default layout: a heavier
// display weight is paid for by a lighter heading tone, so it holds under every preset, light and dark.
export const ACTION_LEADS = ["offer", "cta"];

async function actionLeads(browser, dir, item) {
  const rows = [];
  for (const look of Object.keys(kitLook().presets)) {
    for (const scheme of SCHEMES) {
      const file = join(dir, `${item.id}--default--${look}--${scheme}--weight.html`);
      await writeFile(file, await barePage({ item, layout: "default", look: await presetLook(look), theme: scheme, rel: "./", scripts: await itemScripts(itemElements(item)) }));
      const behind = [];
      for (const width of WIDTHS) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
        try {
          const page = await context.newPage();
          await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          const { order, primary } = await measureWeight(page);
          if (primary?.rank !== 1) behind.push(`the action does not lead at ${width}: ${order.map((o) => `${o.selector} ${o.score}`).join(", ")}`);
        } finally {
          await context.close();
        }
      }
      rows.push({ item: item.id, variant: "default, action weight", look, scheme, ok: behind.length === 0, detail: behind });
      console.error(`${item.id} action weight ${look} ${scheme}: ${behind.length === 0 ? "pass" : "FAIL"}`);
    }
  }
  return rows;
}

// The hints an item may show: its own, and those its layout lists, each at the widths it names.
const allowedHints = (step) => {
  const layout = (step.item.layouts ?? []).find((l) => l.id === step.layout);
  return [...step.item.expected.hint, ...(layout?.expected?.hint ?? [])];
};

// The row of one page, given its step and check-design result; null for a break variant page, which is read only
// for which listed hints show (fixtureNeverShown) and judged by components-check.
export function judgePage(step, r) {
  if (step.variantPage) return null;
  const allowed = allowedHints(step);
  const fails = r.findings.filter((f) => f.level === "fail");
  const hints = [...new Set(unlistedHints(r.findings, allowed).map((f) => `${f.ruleId} at ${f.width}`))];
  // On a fixture page the long text cases (CR7, CR8) run at each width and pass.
  const longText = step.fixture
    ? [
        ...WIDTHS.filter((w) => !r.measures.some((m) => m.width === w && m.extreme && !m.errors.extreme)).map((w) => `the long text cases (CR7, CR8) did not run at ${w}`),
        ...r.findings.filter((f) => ["CR7", "CR8"].includes(f.ruleId) && f.level !== "pass" && f.level !== "fail").map((f) => `${f.ruleId} at ${f.width} is ${f.level}: ${f.message}`),
      ]
    : [];
  const ok = fails.length === 0 && r.uncheckedNorms.length === 0 && hints.length === 0 && longText.length === 0;
  return {
    item: step.item.id,
    variant: step.fixture ?? step.form ?? step.layout,
    look: step.look,
    scheme: step.scheme,
    ok,
    detail: [
      ...fails.map((f) => `fail ${f.ruleId} at ${f.width}: ${f.message}`),
      ...r.uncheckedNorms.map((n) => `unchecked norm ${n.ruleId ?? n}`),
      ...hints.map((h) => `unlisted hint ${h}`),
      ...longText,
    ],
  };
}

export async function visualCheck({ lot, only, componentsDir, out, hintRuns = false }) {
  const kit = await loadItems(componentsDir);
  const chosen = lotItems(lot, kit);
  if (chosen === null) throw new Error(`Lot ${lot} adds no element or section, so there is nothing to check.`);
  const selected = onlyItems(chosen, only);
  const plan = hintRuns ? [...fixturePlan(selected, (f) => existsSync(join(FIXTURE_DIR, f))), ...hintPlan(selected)] : checkPlan(selected);
  const weighed = hintRuns ? selected.pieces.filter((p) => ACTION_LEADS.includes(p.id)) : [];
  if (plan.length === 0 && weighed.length === 0) throw new Error(hintRuns ? "There is no section to check here." : "There is no element or section to check here.");
  const keep = out !== undefined;
  const dir = keep ? resolve(out) : await mkdtemp(join(tmpdir(), "lazuli-visual-check-"));
  const areas = (await loadKit({ dirs: [KIT_RULES_DIR] })).areas.map((a) => a.area);
  const browser = await openBrowser();
  const rows = [];
  const read = [];
  try {
    await copyFonts(dir);
    for (const [i, step] of plan.entries()) {
      // A fixture page is read where it stands, with the fixture LAZULI.md; the other pages are written here.
      let file = join(FIXTURE_DIR, step.fixture ?? "");
      let folder = FIXTURE_DIR;
      const variant = step.fixture ?? step.form ?? step.layout;
      if (!step.fixture) {
        const look = await presetLook(step.look);
        folder = join(dir, step.look);
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, "LAZULI.md"), await lazuliMdFor(step.look));
        file = join(folder, `${step.item.id}--${variant}--${step.scheme}.html`);
        const scripts = await itemScripts(itemElements(step.item));
        await writeFile(file, await barePage({ item: step.item, form: step.form, layout: step.layout, look, theme: step.scheme, rel: "../", scripts }));
      }
      let r;
      try {
        r = await checkDesign({
        target: file,
        cwd: folder,
        widths: WIDTHS,
        browser,
        areas: step.motion ? areas : areas.filter((a) => a !== "motion"),
        sheets: false,
        out: join(step.fixture ? dir : folder, "reports", `${i + 1}.json`),
        });
      } catch (err) {
        rows.push({ item: step.item.id, variant, look: step.look, scheme: step.scheme, ok: false, detail: [`check-design stopped: ${err.message}`] });
        console.error(`${i + 1}/${plan.length} ${step.item.id} ${variant} ${step.look} ${step.scheme}: FAIL`);
        continue;
      }
      read.push({ step, findings: r.findings });
      const row = judgePage(step, r);
      rows.push(...(row ? [row] : []));
      console.error(`${i + 1}/${plan.length} ${step.item.id} ${variant} ${step.look} ${step.scheme}: ${row ? (row.ok ? "pass" : "FAIL") : "read for the listed hints"}`);
    }
    if (hintRuns) {
      rows.push(...fixtureNeverShown(read), ...neverShown(read));
      for (const item of weighed) rows.push(...(await actionLeads(browser, dir, item)));
    }
  } finally {
    await browser.close();
    if (!keep) await rm(dir, { recursive: true, force: true });
  }
  return { rows, dir: keep ? dir : null };
}

// One line per page: item, form or layout, look, scheme, result; then the findings of each failed page.
export function formatTable(rows) {
  const head = ["item", "form or layout", "look", "scheme", "result"];
  const cells = rows.map((r) => [r.item, r.variant, r.look, r.scheme, r.ok ? "pass" : "FAIL"]);
  const width = head.map((h, i) => Math.max(h.length, ...cells.map((c) => c[i].length)));
  const line = (c) => c.map((x, i) => x.padEnd(width[i])).join("  ").trimEnd();
  const lines = [line(head), line(width.map((w) => "-".repeat(w))), ...cells.map(line)];
  for (const r of rows.filter((x) => !x.ok)) lines.push("", `${r.item} ${r.variant} ${r.look} ${r.scheme}:`, ...r.detail.map((d) => `  ${d}`));
  const failed = rows.filter((r) => !r.ok).length;
  lines.push("", `${rows.length - failed} of ${rows.length} pages pass.`);
  return lines.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const known = new Set(["--lot", "--only", "--components", "--out"]);
  const bad = args.filter((a, i) => a.startsWith("--") && a !== "--hints" && !known.has(a) && !known.has(args[i - 1]));
  const lot = value("--lot")?.toUpperCase();
  const missing = [...known].filter((f) => args.includes(f) && (!value(f) || value(f).startsWith("--")));
  if (bad.length > 0 || missing.length > 0 || (lot !== undefined && !LOTS.includes(lot))) {
    console.error("Usage: node scripts/visual-check.mjs [--hints] [--lot <C-H>] [--only <id>,<id>] [--components <dir>] [--out <dir>]");
    process.exit(2);
  }
  let result;
  try {
    result = await visualCheck({ lot, hintRuns: args.includes("--hints"), only: value("--only"), componentsDir: value("--components") ? resolve(value("--components")) : undefined, out: value("--out") });
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  console.log(formatTable(result.rows));
  if (result.dir) console.log(`Pages and reports: ${result.dir}`);
  process.exit(result.rows.every((r) => r.ok) ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
