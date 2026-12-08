import fs from "node:fs/promises";
import path from "node:path";
import { OFF_TOP_NOTE, VIEWPORT_HEIGHT, offTop, openBrowser, openTarget, resolveTarget } from "../browser.mjs";
import { FULL_PAGE_CAP_PX } from "./capture.mjs";
import { MEASURERS, measurersFor } from "../measure/registry.mjs";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { evaluate } from "../report/evaluate.mjs";
import { formatReport } from "../report/format.mjs";
import { noteGuessChanges } from "../report/evaluators/weight.mjs";
import { emptyBrand, isAssetGoal, isOptionsGoal, readLazuliMd } from "../project/lazuli-md.mjs";
import { AssetInputError, assetDir, assetOfType, loadAssetBytes, resolveAsset } from "../measure/asset.mjs";
import { applyBreaks, applyDeclarations, matchGoals, relativeFile, sameTarget } from "../project/match.mjs";
import { gateStatus } from "../project/gate.mjs";
import { makeBlindFolder, removeBlindFolder } from "../project/blind.mjs";
import { loadElements } from "../components/load.mjs";
import { resolveTheme } from "./add.mjs";
import { buildFingerprint } from "../variety/fingerprint.mjs";
import { compareWithHistory, lazuliHome, pageName, projectHashes, readHistory, readProjectFingerprints, readSalt, recordFingerprint } from "../variety/history.mjs";

// Technical limits of the viewport height in px, not rules: below 100 px no page lays out as a screen, and
// above the full-page capture cap (FULL_PAGE_CAP_PX) a first view would be taller than anything the kit captures.
// capture.mjs imports this file, so the cap is read when called, never while this module loads.
export const MIN_HEIGHT_PX = 100;
export const maxHeightPx = () => FULL_PAGE_CAP_PX;

export class HeightInputError extends Error {
  constructor() {
    super(`--height needs a whole number of px from ${MIN_HEIGHT_PX} to ${maxHeightPx()}.`);
    this.name = "HeightInputError";
    this.code = "HEIGHT_INPUT";
  }
}

// A height is a whole number from MIN_HEIGHT_PX to maxHeightPx(); anything else is refused, never turned into the default.
export function checkHeight(height) {
  if (height !== undefined && !(Number.isInteger(height) && height >= MIN_HEIGHT_PX && height <= maxHeightPx())) throw new HeightInputError();
}

export class UnknownAreaError extends Error {
  constructor(name, known) {
    super(`Unknown area ${name}. Known areas: ${known.join(", ")}.`);
    this.name = "UnknownAreaError";
    this.code = "UNKNOWN_AREA";
  }
}

export class ScreensInputError extends Error {
  constructor() {
    super("check-design --site needs two or more screens: add Target lines to the goals in LAZULI.md or give more targets.");
    this.name = "ScreensInputError";
    this.code = "SCREENS_INPUT";
  }
}

// Rules and measured rules per area. A measurer that failed at any width (failed: its names) no longer
// counts its rules as measured in the area it serves, and the area lists it. When site measurers were
// selected but had fewer than two screens (siteSkipped), their rules are not counted as measured either.
// A rule counts only when this run can run its measurer: page and site measurers on a page run, the asset
// measurers of the asset's kind on an asset run (kind). all: every registered measurer, so a page run still
// knows which rules read assets. On a page run an area with an asset rule and no page or site rule is
// assetOnly (the report leaves it out when it has no finding).
export function areaCoverage(areas, rules, measurers, { failed = new Set(), siteSkipped = false, kind = null, all = measurers } = {}) {
  const skippedIds = siteSkipped ? measurers.filter((x) => x.scope === "site").flatMap((x) => x.ids) : [];
  const owner = (r) => all.find((x) => x.ids.includes(r.measure));
  const runnable = (r) => {
    const o = owner(r);
    return kind ? o?.scope === "asset" && o.kind === kind : o?.scope !== "asset";
  };
  return areas.map((a) => {
    const own = rules.filter((r) => r.area === a.area);
    const counted = own.filter((r) => r.measure && runnable(r) && !skippedIds.includes(r.measure));
    const entry = { area: a.area, title: a.title, rules: own.length, measured: counted.length };
    if (!kind) {
      const scopes = own.filter((r) => r.measure).map((r) => owner(r)?.scope);
      if (scopes.includes("asset") && !scopes.some((s) => s === "page" || s === "site")) entry.assetOnly = true;
    }
    const down = measurers.filter((x) => failed.has(x.name) && own.some((r) => x.ids.includes(r.measure)));
    if (down.length > 0) {
      entry.failed = down.map((x) => x.name);
      entry.measured = counted.filter((r) => !down.some((x) => x.ids.includes(r.measure))).length;
    }
    return entry;
  });
}

// Opens every screen at one width and runs the site measurers on them. A screen that cannot be opened
// stops the site measurers at that width with an error naming it. Every context closes in finally.
async function measureSite({ browser, screens, width, height, cwd, siteMeasurers, rules, goals }) {
  const m = { width, height, errors: {} };
  const pages = [];
  try {
    let failure = null;
    for (const target of screens) {
      try {
        pages.push({ target, page: await openTarget(browser, target, width, { cwd, height }) });
      } catch (err) {
        failure = `Screen ${target} could not be opened: ${String(err?.message ?? err).split("\n")[0]}`;
        break;
      }
    }
    for (const measurer of siteMeasurers) {
      if (failure) {
        m[measurer.name] = null;
        m.errors[measurer.name] = failure;
        continue;
      }
      try {
        const own = rules.filter((r) => r.measure && measurer.ids.includes(r.measure));
        m[measurer.name] = await measurer.run(pages, { width, screens: [...screens], goals, rules: own });
      } catch (err) {
        m[measurer.name] = null;
        m.errors[measurer.name] = err?.message ?? String(err);
      }
    }
  } finally {
    for (const { page } of pages) await page.context().close().catch(() => {});
  }
  return m;
}

// Runs the asset measurers of the asset's kind: once per size for a piece, once for a symbol. A throw becomes
// errors[name] on that entry, except an AssetInputError (an input the measurer found unusable once loaded),
// which is rethrown. Each entry's width is a size label.
export async function measureAsset({ asset, browser, measurers, rules, cwd, md, goals }) {
  const own = measurers.filter((x) => x.scope === "asset" && x.kind === asset.kind);
  const base = { browser, cwd, brand: md?.brand ?? emptyBrand(), goals, dir: assetDir(cwd, asset.target) };
  const ctxOf = (x, size) => ({ ...base, rules: rules.filter((r) => r.measure && x.ids.includes(r.measure)), size });
  const measures = [];
  const written = [];
  if (own.length === 0) return { measures, written, notes: [] };
  const runOne = async (m, x, size) => {
    try {
      const report = await x.run(asset, ctxOf(x, size));
      m[x.name] = report;
      written.push(...(report?.written ?? []));
    } catch (err) {
      if (err?.code === "ASSET_INPUT") throw err;
      m[x.name] = null;
      m.errors[x.name] = err?.message ?? String(err);
    }
  };
  if (asset.kind === "piece") {
    for (const size of asset.sizes) {
      const m = { width: `${size.width}x${size.height}`, errors: {} };
      for (const x of own) await runOne(m, x, size);
      measures.push(m);
    }
  } else {
    const m = { width: SYMBOL_LABEL, errors: {} };
    for (const x of own) await runOne(m, x, null);
    // The label is the ladder the measurer read, largest to smallest; it stays SYMBOL_LABEL when none was read.
    const read = own.map((x) => m[x.name]?.sizes).find((s) => Array.isArray(s) && s.length > 0);
    if (read) m.width = `${Math.max(...read)} to ${Math.min(...read)}`;
    measures.push(m);
  }
  // finish gets the files this run wrote (ctx.written) and returns { written, notes }.
  const notes = [];
  for (const x of own.filter((y) => typeof y.finish === "function")) {
    try {
      const done = await x.finish(asset, { ...ctxOf(x, null), written: [...written] });
      written.push(...(done?.written ?? []));
      notes.push(...(done?.notes ?? []));
    } catch (err) {
      if (err?.code === "ASSET_INPUT") throw err;
      const last = measures.at(-1);
      if (last && !last.errors[x.name]) last.errors[x.name] = err?.message ?? String(err);
    }
  }
  return { measures, written, notes };
}

const SYMBOL_LABEL = "no size read";

// check-design --asset: one asset, no page target. Areas: --area when given, else every area with a rule
// read by an asset measurer of this kind. Goals, breaks and effects work as for a page.
async function checkAsset({ asset: assetTarget, sizes, target, more, out, copyTo, cwd, givenBrowser, registered, allMeasurers, wanted }) {
  if (target !== undefined || more.length > 0) throw new AssetInputError("check-design --asset checks one asset; give no page target with it.");
  // Read before any browser opens: a missing local file and a piece without a size fail here.
  const md = await readLazuliMd(cwd);
  let asset = resolveAsset({ target: assetTarget, sizes, cwd, md });
  const kit = await loadKit({
    dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR],
    projectDir: path.join(cwd, ".lazuli", "rules"),
  });
  const known = kit.areas.map((a) => a.area);
  for (const name of wanted ?? []) {
    if (!known.includes(name)) throw new UnknownAreaError(name, known);
  }
  const goals = matchGoals(md, assetTarget, cwd);
  const browser = givenBrowser ?? (await openBrowser());
  let chosen;
  let rules;
  let measurers;
  let result;
  try {
    // A web URL with no known extension: the content type of its bytes decides the kind.
    if (asset.kind === null) asset = assetOfType(asset, (await loadAssetBytes(asset, browser)).type, { sizes });
    const ofKind = (x) => x.scope === "asset" && x.kind === asset.kind;
    const readers = registered.filter(ofKind);
    chosen = kit.areas.filter((a) => (wanted ? wanted.includes(a.area) : kit.rules.some((r) => r.area === a.area && readers.some((x) => x.ids.includes(r.measure)))));
    rules = kit.rules.filter((r) => chosen.some((a) => a.area === r.area));
    measurers = (allMeasurers ? registered : measurersFor(rules, registered)).filter(ofKind);
    result = await measureAsset({ asset, browser, measurers, rules, cwd, md, goals });
  } finally {
    if (!givenBrowser) await browser.close();
  }
  const { target: t, kind, raster, sizes: s, notes } = asset;
  const blindSheet = kind === "symbol" ? await copyBlindSheet(cwd, assetTarget, result.written) : null;
  await keepPageReport(cwd, out, assetTarget);
  return summarize({
    kit,
    chosen,
    rules,
    measurers,
    registered,
    measures: result.measures,
    siteMeasures: [],
    siteMeasurers: [],
    screens: [t],
    siteShort: false,
    siteSkipped: false,
    md,
    goals,
    target: t,
    cwd,
    out,
    copyTo,
    kind,
    asset: { target: t, kind, raster, sizes: s, written: result.written, notes: [...notes, ...result.notes], ...(blindSheet ? { blindSheet } : {}) },
  });
}

// A piece's page run (text contrast RV2 and type) comes before its --asset run, which writes the same report
// file: a page report of the same target found there is kept beside it as PAGE_REPORT, so capture puts both in
// the reviewer packet.
export const PAGE_REPORT = "report-page.json";
async function keepPageReport(cwd, out, target) {
  const file = path.resolve(cwd, out);
  let parsed;
  try {
    parsed = JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return;
  }
  if (parsed?.asset || typeof parsed?.target !== "string" || !sameTarget(parsed.target, target, cwd)) return;
  await fs.copyFile(file, path.join(path.dirname(file), PAGE_REPORT));
}

// The blind look (GR5) gets a neutral copy of the symbol's contact sheet: sheet.png in a fresh lz-<token> folder
// outside the project (as the first look's images), so neither its path nor its pixels name the file, the
// project or the brand. The folder of the previous run of this asset, kept in <assetDir>/blind.json, is removed.
// Returns the copy's path, or null when the run wrote no sheet.
async function copyBlindSheet(cwd, target, written) {
  const sheet = written.find((f) => path.basename(f) === "symbol-sheet.png");
  if (!sheet) return null;
  const memo = path.join(assetDir(cwd, target), "blind.json");
  try {
    await removeBlindFolder(JSON.parse(await fs.readFile(memo, "utf8")));
  } catch {
    // no earlier blind sheet, or one already removed
  }
  const blind = await makeBlindFolder(cwd);
  const copy = path.join(blind.dir, "sheet.png");
  await fs.copyFile(sheet, copy);
  await fs.writeFile(memo, JSON.stringify(blind));
  return copy;
}

export async function checkDesign({
  target,
  screens: more = [],
  site = false,
  widths = [1440, 768, 390],
  // The viewport height of every page this run opens, in px.
  height = VIEWPORT_HEIGHT,
  out = ".lazuli/report.json",
  // A second file the report is also written to (CLI --out); the report at `out` is always written.
  copyTo,
  cwd = process.cwd(),
  browser: givenBrowser,
  measurers: registered = MEASURERS,
  allMeasurers = false,
  areas: wanted,
  asset,
  sizes = null,
  // Review sheets (the chart sheet) are written unless the post-edit hook turned them off (LAZULI_SHEETS=off).
  sheets = process.env.LAZULI_SHEETS !== "off",
  // record: true (the CLI) writes the page fingerprint to the project's .lazuli/fingerprints.jsonl and to the
  // person's history under home, for a local file or a goal's Target; programmatic runs read the history but write
  // nothing.
  record = false,
  home = lazuliHome(),
}) {
  checkHeight(height);
  if (asset !== undefined) {
    return checkAsset({ asset, sizes, target, more, out, copyTo, cwd, givenBrowser, registered, allMeasurers, wanted });
  }
  // A missing local file fails here, before any browser starts.
  for (const s of [target, ...more]) resolveTarget(s, cwd);
  const kit = await loadKit({
    dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR],
    projectDir: path.join(cwd, ".lazuli", "rules"),
  });
  const known = kit.areas.map((a) => a.area);
  for (const name of wanted ?? []) {
    if (!known.includes(name)) throw new UnknownAreaError(name, known);
  }
  const chosen = kit.areas.filter((a) => !wanted || wanted.includes(a.area));
  const rules = kit.rules.filter((r) => chosen.some((a) => a.area === r.area));
  // Only the measurers that a selected rule uses run (allMeasurers: true runs every given one, for tests).
  const measurers = allMeasurers ? registered : measurersFor(rules, registered);
  const pageMeasurers = measurers.filter((x) => x.scope === "page");
  const siteMeasurers = measurers.filter((x) => x.scope === "site");
  // Read before any browser opens: measurers get the goals of this page (ctx.goals, in file order).
  const md = await readLazuliMd(cwd);
  const goals = matchGoals(md, target, cwd);
  // The distinct screens, in order: the target, the other targets given, then with --site the Target of
  // every goal that is a page (a derived piece, a symbol or a folder of options is not a screen). The same page written two ways counts once.
  const fromGoals = site ? (md?.goals ?? []).filter((g) => g.target && !isAssetGoal(g) && !isOptionsGoal(g)) : [];
  const candidates = [...more, ...fromGoals.map((g) => g.target)];
  const screens = [target];
  for (const s of candidates) if (!screens.some((x) => sameTarget(x, s, cwd))) screens.push(s);
  for (const s of screens) {
    try {
      resolveTarget(s, cwd);
    } catch (err) {
      // A screen read from LAZULI.md names the line it came from, so the person knows what to fix.
      const goal = err?.code === "FILE_NOT_FOUND" && !more.includes(s) && fromGoals.find((g) => g.target === s);
      if (goal) err.message += ` (from the line "Target: ${s}" of the goal "${goal.piece}" in LAZULI.md).`;
      throw err;
    }
  }
  if (site && screens.length < 2) throw new ScreensInputError();
  // With one screen the site measurers do not run and their rules are not counted as measured. The report
  // says so (siteSkipped) only when more screens were given and they were the same page.
  const siteShort = siteMeasurers.length > 0 && screens.length < 2;
  const siteSkipped = siteShort && more.length > 0;
  const browser = givenBrowser ?? (await openBrowser());
  const opened = [];
  const measures = [];
  const siteMeasures = [];
  const cache = new Map();
  const once = (key, fn) => {
    if (!cache.has(key)) cache.set(key, Promise.resolve().then(fn));
    return cache.get(key);
  };
  try {
    for (const width of widths) {
      const ctx = {
        width,
        target,
        goals,
        // A file an options goal covers is read as an option, by its data-block marks, as render-options reads it.
        options: goals.some(isOptionsGoal),
        brand: md?.brand ?? emptyBrand(),
        once,
        cwd,
        sheets,
        // Pages opened here may be shared across widths through once(), so they close at the end.
        // bare and prepare: a raw open with an init script and a route (the motion recorder); noScript and
        // navigate: a script-free open whose document the caller serves (the extreme case pages).
        openPage: async (opts = {}) => {
          const p = await openTarget(browser, target, opts.width ?? width, { still: opts.still, bare: opts.bare, prepare: opts.prepare, noScript: opts.noScript, navigate: opts.navigate, cwd, height });
          opened.push(p.context());
          return p;
        },
      };
      const page = await openTarget(browser, target, width, { cwd, height });
      try {
        const m = { width, height, errors: {}, ...(offTop(page) ? { page: { notes: [OFF_TOP_NOTE] } } : {}) };
        for (const measurer of pageMeasurers) {
          try {
            // ctx.rules: the selected rules whose measure is one of this measurer's ids.
            const own = rules.filter((r) => r.measure && measurer.ids.includes(r.measure));
            m[measurer.name] = await measurer.run(page, { ...ctx, rules: own });
          } catch (err) {
            m[measurer.name] = null;
            m.errors[measurer.name] = err?.message ?? String(err);
          }
        }
        measures.push(m);
      } finally {
        await page.context().close();
      }
    }
    // Site measurers compare the screens after the page phase, once per width.
    if (siteMeasurers.length > 0 && screens.length >= 2) {
      for (const width of widths) {
        siteMeasures.push(await measureSite({ browser, screens, width, height, cwd, siteMeasurers, rules, goals }));
      }
    }
  } finally {
    for (const c of opened) await c.close().catch(() => {});
    if (!givenBrowser) await browser.close();
  }
  const fingerprint = await addFingerprints({ measures, md, kitRules: kit.rules, cwd, target, home });
  // Only the person's own pages are recorded: a local file, or a URL a goal names. Any other URL is a page looked
  // at (a reference, someone else's site), which would make the history read as work the person did.
  const own = relativeFile(target, cwd) !== null || goals.length > 0;
  if (record && fingerprint && !own) {
    measures[0].variety.notes.push(`${target} is not a local file nor the Target of a goal in LAZULI.md, so its fingerprint was not recorded.`);
  }
  if (record && fingerprint && own) {
    try {
      const { notes } = await recordFingerprint({ cwd, fingerprint, home, md, page: target });
      measures[0].variety.notes.push(...notes);
    } catch (err) {
      measures[0].variety.notes.push(`The page fingerprint could not be recorded in the history: ${err?.message ?? err}`);
    }
  }
  return summarize({ kit, chosen, rules, measurers, registered, measures, siteMeasures, siteMeasurers, screens, siteShort, siteSkipped, md, goals, target, cwd, out, copyTo, viewportHeight: height });
}

// The page fingerprint at each width the variety measurer read, with what UV1 and UV2 compare it to: the other
// projects of the person's history (recent) and the other pages of this project (pages). Returns the fingerprint of
// the first width, or null when the variety measurer did not run or the fingerprint could not be built (noted).
async function addFingerprints({ measures, md, kitRules, cwd, target, home }) {
  const reads = measures.filter((m) => m.variety);
  if (reads.length === 0) return null;
  try {
    const theme = md ? resolveTheme(md.brand, undefined, []) : null;
    const { elements: kitElements } = await loadElements({ rules: kitRules });
    const history = await readHistory(home);
    const own = projectHashes(cwd, await readSalt(home));
    const project = await readProjectFingerprints(cwd);
    const page = pageName(cwd, target);
    for (const m of reads) {
      const fingerprint = buildFingerprint({ look: md?.look, report: m.variety, typeReport: m.type, brand: md?.brand, theme, kitElements });
      Object.assign(m.variety, { fingerprint }, compareWithHistory({ fingerprint, entries: history.entries, project: own, lines: project.entries, page }));
      m.variety.notes.push(...history.notes, ...project.notes);
    }
  } catch (err) {
    for (const m of reads) m.variety.notes.push(`The page fingerprint could not be built: ${err?.message ?? err}`);
    return null;
  }
  return reads[0].variety.fingerprint;
}

// Coverage, findings, breaks and recorded effects of a run, written to the report file. kind and asset are set
// on an asset run.
async function summarize({ kit, chosen, rules, measurers, registered, measures, siteMeasures, siteMeasurers, screens, siteShort, siteSkipped, md, goals, target, cwd, out, copyTo, kind = null, asset, viewportHeight }) {
  const failedNames = new Set([...measures, ...siteMeasures].flatMap((m) => Object.keys(m.errors)));
  const areas = areaCoverage(chosen, rules, measurers, { failed: failedNames, siteSkipped: siteShort, kind, all: registered });
  // The site measurers that did not run for want of a second screen, named in the report: every one when more
  // screens were given and they were the same page (siteSkipped); with a single target only terms, whose rules
  // read nothing on one screen, so coherence stays unnamed there as before.
  const notRun = siteShort ? siteMeasurers.map((x) => x.name) : [];
  const siteNotMeasured = siteSkipped ? notRun : notRun.filter((name) => name === "terms");

  // A norm or learned rule whose measurer failed could not be checked; the CLI exits 1 for it, like a fail.
  const failedMeasurers = measurers.filter((x) => failedNames.has(x.name));
  const uncheckedNorms = rules
    .filter((r) => (r.origin === "norm" || r.origin === "project") && r.status !== "hypothesis" && failedMeasurers.some((x) => x.ids.includes(r.measure)))
    .map((r) => r.id);

  // Every kit and project rule id counts as known, not only the selected areas, so --area never makes a break look misspelled.
  // Site findings carry the screens they compare. A guessed main action that differs between widths says so.
  const siteFindings = evaluate(rules, siteMeasures, siteMeasurers).map((f) => ({ ...f, screens: [...screens] }));
  const broken = applyBreaks([...noteGuessChanges(evaluate(rules, measures, measurers), measures), ...siteFindings], md?.breaks ?? [], goals, kit.rules, new Set(kit.rules.map((r) => r.id)), target, cwd);
  const { applied, unapplied: allUnapplied } = broken;
  // A declared move (UC9 for UR3) changes a hint only where the finding measured the move.
  const { findings, applied: declarations, notHeld } = applyDeclarations(broken.findings, md, goals, kit.rules, target, cwd);
  // With --area, a break on a rule of an area that was not selected has no findings here, which is not a fault of the break.
  const selected = new Set(rules.map((r) => r.id.toLowerCase()));
  // A break on a move that declared a finding did its work, so it is not listed as unapplied.
  const declaredBy = (u) => declarations.some((d) => d.by === "break" && d.move.toLowerCase() === String(u.rule).trim().toLowerCase() && d.piece === u.piece);
  // A break on a move that a finding read here for its piece, where the move did not hold, was measured: it says so,
  // and says the move is not on the page when every such reading was absent.
  const readReason = (u) => {
    const reads = notHeld.filter((n) => n.move.toLowerCase() === String(u.rule).trim().toLowerCase() && n.piece.trim().toLowerCase() === String(u.piece).trim().toLowerCase());
    if (reads.length === 0) return null;
    return reads.every((n) => n.absent) ? "the move was read and is not on this page" : "the move was read and did not hold on this page";
  };
  const unapplied = allUnapplied
    .filter((u) => (!(u.reason.startsWith("no fail or hint") || u.reason === "not measured by check-design") || selected.has(String(u.rule).trim().toLowerCase())) && !declaredBy(u))
    .map((u) => (u.reason === "not measured by check-design" && readReason(u) ? { ...u, reason: readReason(u) } : u));
  // A records file that cannot be read never stops the measuring: the goals just show no recorded check.
  let effects = [];
  const problems = [...(md?.problems ?? [])];
  try {
    effects = (await gateStatus({ cwd, md, target })).goals;
  } catch (err) {
    problems.push(err?.message ?? String(err));
  }
  const outFile = path.resolve(cwd, out);
  const copyFile = copyTo ? path.resolve(cwd, copyTo) : null;
  const result = {
    target,
    ...(asset ? { asset } : {}),
    ...(viewportHeight ? { viewportHeight } : {}),
    screens,
    areas,
    findings,
    measures,
    siteMeasures,
    siteSkipped,
    siteNotMeasured,
    uncheckedNorms,
    hasLazuliMd: md !== null,
    mode: md?.mode ?? null,
    goals,
    effects,
    unmatchedGoals: (md?.goals.length ?? 0) - goals.length,
    breaks: applied,
    declarations,
    unappliedBreaks: unapplied,
    problems,
    projectProblems: kit.projectProblems,
    reportPath: outFile,
    ...(copyFile ? { copiedTo: copyFile } : {}),
  };

  await fs.mkdir(path.dirname(outFile), { recursive: true });
  await fs.writeFile(outFile, JSON.stringify(result, null, 2));
  if (copyFile) {
    await fs.mkdir(path.dirname(copyFile), { recursive: true });
    // A .txt name (any case) gets the text report the CLI prints; any other name gets the JSON.
    const asText = path.extname(copyFile).toLowerCase() === ".txt";
    await fs.writeFile(copyFile, asText ? formatReport(result) + "\n" : JSON.stringify(result, null, 2));
  }
  return result;
}
