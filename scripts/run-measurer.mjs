// Runs one registered measurer and its evaluators on a target, outside check-design.
// check-design only runs measurers that a real rule references, so a new measurer is invisible
// to `npm run smoke` until its rules land; this script exercises it directly.
//
//   node scripts/run-measurer.mjs <measurer> <url-or-path> [--width 1440,390] [--rules <yaml>]
//   node scripts/run-measurer.mjs <site measurer> <screen1> <screen2> [...] [--width 1440,390] [--rules <yaml>]
//   node scripts/run-measurer.mjs <asset measurer> <file-or-url> [--size 1200x630] [--rules <yaml>]
//
// A site measurer (scope "site") takes two or more screens: at each width one browser opens every screen,
// a screen that cannot be opened is left out with a note, and every page is closed before the next width.
// Exit 0 unless the measurer throws (1), the arguments are wrong (2) or the target is unreachable (3; for a
// site measurer, when fewer than two screens open at a width).
import fs from "node:fs/promises";
import { parse } from "yaml";
import { openBrowser, openTarget, resolveTarget } from "../src/browser.mjs";
import { MEASURERS } from "../src/measure/registry.mjs";
import { evaluate } from "../src/report/evaluate.mjs";
import { parseSizes, readLazuliMd } from "../src/project/lazuli-md.mjs";
import { matchGoals } from "../src/project/match.mjs";
import { assetOfType, loadAssetBytes, resolveAsset } from "../src/measure/asset.mjs";
import { measureAsset } from "../src/commands/check-design.mjs";

const USAGE =
  "Usage: node scripts/run-measurer.mjs <measurer> <url-or-path> [--width 1440,390] [--rules <yaml>]\n" +
  "       node scripts/run-measurer.mjs <site measurer> <screen1> <screen2> [...] [--width 1440,390] [--rules <yaml>]\n" +
  "       node scripts/run-measurer.mjs <asset measurer> <file-or-url> [--size 1200x630] [--rules <yaml>]";

function parseArgs(argv) {
  const positional = [];
  const opts = { widths: [1440, 390], rules: null, sizes: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--width") opts.widths = String(argv[++i] ?? "").split(",").map(Number);
    else if (argv[i] === "--size") opts.sizes = parseSizes(argv[++i]);
    else if (argv[i] === "--rules") opts.rules = argv[++i];
    else positional.push(argv[i]);
  }
  return { positional, opts };
}

const describe = (value) => {
  if (Array.isArray(value)) return `[${value.length}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).join(", ")}}`;
  return JSON.stringify(value);
};

async function main() {
  const { positional, opts } = parseArgs(process.argv.slice(2));
  const [name, target, ...more] = positional;
  const measurer = MEASURERS.find((m) => m.name === name);
  const site = measurer?.scope === "site";
  // A site measurer needs two or more screens; a page measurer takes one target.
  const badCount = site ? more.length < 1 : more.length > 0;
  if (!measurer || !target || badCount || opts.sizes === null || opts.widths.some((w) => !Number.isFinite(w) || w <= 0)) {
    console.error(measurer || !name ? USAGE : `Unknown measurer ${name}. Known: ${MEASURERS.map((m) => m.name).join(", ")}.\n${USAGE}`);
    return 2;
  }
  let rules = [];
  if (opts.rules) {
    const parsed = parse(await fs.readFile(opts.rules, "utf8"));
    rules = Array.isArray(parsed) ? parsed : (parsed?.rules ?? []);
  }
  const own = rules.filter((r) => r.measure && measurer.ids.includes(r.measure));
  if (site) return runSite(measurer, [target, ...more], opts.widths, own);
  if (measurer.scope === "asset") return runAsset(measurer, target, opts.sizes, own);
  try {
    resolveTarget(target);
  } catch (err) {
    console.error(`target unreachable: ${err.message}`);
    return 3;
  }
  // ctx.goals as check-design builds it: the goals of LAZULI.md in the working folder whose Target is this page.
  const cwd = process.cwd();
  const goals = matchGoals(await readLazuliMd(cwd), target, cwd);
  if (goals.length > 0) console.log(`goals: ${goals.map((g) => g.piece).join(", ")}`);

  const browser = await openBrowser();
  const opened = [];
  const cache = new Map();
  const once = (key, fn) => {
    if (!cache.has(key)) cache.set(key, Promise.resolve().then(fn));
    return cache.get(key);
  };
  let code = 0;
  try {
    for (const width of opts.widths) {
      let page;
      try {
        page = await openTarget(browser, target, width);
      } catch (err) {
        console.error(`width ${width}: target unreachable: ${err?.message ?? err}`);
        return 3;
      }
      try {
        const ctx = {
          width,
          target,
          goals,
          once,
          rules: own,
          cwd,
          openPage: async (o = {}) => {
            const p = await openTarget(browser, target, o.width ?? width, { still: o.still, bare: o.bare, prepare: o.prepare, noScript: o.noScript, navigate: o.navigate });
            opened.push(p.context());
            return p;
          },
        };
        const started = Date.now();
        let report;
        try {
          report = await measurer.run(page, ctx);
        } catch (err) {
          console.error(`width ${width}: ${name} failed: ${err?.stack ?? err}`);
          code = 1;
          continue;
        }
        print(name, width, report, own, ((Date.now() - started) / 1000).toFixed(1));
      } finally {
        await page.context().close();
      }
    }
  } finally {
    for (const c of opened) await c.close().catch(() => {});
    await browser.close();
  }
  return code;
}

// Prints a measurer's report, its findings and its notes at one width.
function print(name, width, report, own, seconds) {
  console.log(`\nwidth ${width}: ${name} in ${seconds} s`);
  for (const [key, value] of Object.entries(report ?? {})) console.log(`  ${key}: ${describe(value)}`);
  const findings = evaluate(own, [{ width, [name]: report }], MEASURERS);
  console.log(`  findings: ${findings.length}`);
  for (const f of findings) {
    console.log(`  [${f.level}] ${f.ruleId} ${f.name}: ${f.message}`);
    for (const e of f.evidence) console.log(`      ${e}`);
  }
  for (const note of report?.notes ?? []) console.log(`  note: ${note}`);
}

// An asset measurer: resolveAsset and measureAsset as check-design --asset runs them, then each entry's shape.
// A missing file or an asset that cannot be loaded is unreachable (3); an asset of the other kind or an input
// the measurer refuses is bad usage (2).
async function runAsset(measurer, target, sizes, own) {
  const { name } = measurer;
  const cwd = process.cwd();
  const md = await readLazuliMd(cwd);
  let asset;
  try {
    asset = resolveAsset({ target, sizes: sizes ?? null, cwd, md });
  } catch (err) {
    console.error(err?.code === "FILE_NOT_FOUND" ? `target unreachable: ${err.message}` : err.message);
    return err?.code === "FILE_NOT_FOUND" ? 3 : 2;
  }
  const goals = matchGoals(md, target, cwd);
  const browser = await openBrowser();
  try {
    if (asset.kind === null) asset = assetOfType(asset, (await loadAssetBytes(asset, browser)).type, { sizes: sizes ?? null });
    if (asset.kind !== measurer.kind) {
      console.error(`${name} reads a ${measurer.kind}; ${target} is a ${asset.kind}.`);
      return 2;
    }
    for (const n of asset.notes) console.log(`note: ${n}`);
    const started = Date.now();
    const { measures, written } = await measureAsset({ asset, browser, measurers: [measurer], rules: own, cwd, md, goals });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    for (const m of measures) {
      if (m.errors[name]) console.error(`size ${m.width}: ${name} failed: ${m.errors[name]}`);
      else print(name, m.width, m[name], own, seconds);
    }
    for (const f of written) console.log(`written: ${f}`);
    return measures.some((m) => m.errors[name]) ? 1 : 0;
  } catch (err) {
    if (err?.code !== "ASSET_INPUT") throw err;
    console.error(err.message);
    return err.message.startsWith("Asset could not be loaded:") ? 3 : 2;
  } finally {
    await browser.close();
  }
}

// A site measurer: one browser for every screen; at each width every screen is opened in argument order
// and every context is closed in finally. A screen that fails to open is noted and left out; the others
// still run.
async function runSite(measurer, screens, widths, own) {
  const { name } = measurer;
  for (const s of screens) {
    try {
      resolveTarget(s);
    } catch (err) {
      console.error(`target unreachable: ${err.message}`);
      return 3;
    }
  }
  const cwd = process.cwd();
  const goals = matchGoals(await readLazuliMd(cwd), screens[0], cwd);
  const browser = await openBrowser();
  let code = 0;
  try {
    for (const width of widths) {
      const pages = [];
      try {
        const failed = [];
        for (const target of screens) {
          try {
            pages.push({ target, page: await openTarget(browser, target, width) });
          } catch (err) {
            failed.push(`Screen ${target} could not be opened: ${String(err?.message ?? err).split("\n")[0]}`);
          }
        }
        for (const f of failed) console.error(`width ${width}: ${f}`);
        if (pages.length < 2) {
          console.error(`width ${width}: fewer than two screens opened.`);
          return 3;
        }
        const started = Date.now();
        let report;
        try {
          report = await measurer.run(pages, { width, screens, goals, rules: own });
        } catch (err) {
          console.error(`width ${width}: ${name} failed: ${err?.stack ?? err}`);
          code = 1;
          continue;
        }
        if (Array.isArray(report?.notes)) report.notes.push(...failed);
        print(name, width, report, own, ((Date.now() - started) / 1000).toFixed(1));
      } finally {
        for (const { page } of pages) await page.context().close().catch(() => {});
      }
    }
  } finally {
    await browser.close();
  }
  return code;
}

process.exitCode = await main().catch((err) => {
  console.error(err?.stack ?? err);
  return 1;
});
