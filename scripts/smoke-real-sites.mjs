// Real-site smoke: runs check-design on live pages (read-only, load only) and
// checks the shape of the JSON result, runs check-design --asset on each site's declared icon and og:image (smokeAssets),
// then maps one simulated task step and closes it (smokeTask). Exit 0 all ok, 1 a failure or a loader safety
// refusal (logged as REFUSED), 3 a site was unreachable and nothing else failed, 2 no usable smoke config.
// The real sites live in an untracked config (.local/smoke.json, shape in scripts/smoke.example.json), read by
// the main only, never at import. Log lines name a site by its label, never by its host.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configUrls, makeScrubber, readDeny } from "../src/private-strings.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BIN = path.join(ROOT, "bin", "lazuli.mjs");

export class SmokeConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "SmokeConfigError";
    this.code = "SMOKE_CONFIG";
  }
}

const SETUP_MESSAGE = "No smoke sites configured. Copy scripts/smoke.example.json to .local/smoke.json and list real sites you may load read-only.";
const isHttps = (url) => {
  try {
    return typeof url === "string" && new URL(url).protocol === "https:";
  } catch {
    return false;
  }
};

// Reads and checks the smoke config: { sites: [{ label, url }], screens: [url], task: { url, audience } }.
// sites are the single-page, favicon and og:image runs; screens are pages of one site for the site measurers
// (coherence), and a missing page makes that run unreachable (3), not a fail; task is the simulated task
// (task.url need not be one of sites). Reads only the file; every problem found is one line of one error.
export async function loadSmokeConfig(file = process.env.LAZULI_SMOKE_CONFIG ?? path.join(ROOT, ".local", "smoke.json")) {
  let text;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") throw new SmokeConfigError(SETUP_MESSAGE);
    throw err;
  }
  let config;
  try {
    config = JSON.parse(text);
  } catch (err) {
    throw new SmokeConfigError(`the smoke config is not valid JSON (${err.message})`);
  }
  const problems = [];
  const sites = config?.sites;
  if (!Array.isArray(sites) || sites.length === 0 || !sites.every((s) => typeof s?.label === "string" && s.label.trim() !== "" && typeof s?.url === "string")) {
    problems.push("sites must be a non-empty list of { label, url }");
  } else {
    for (const s of sites) if (!isHttps(s.url)) problems.push(`${s.url}: smoke sites must be https URLs`);
  }
  const screens = config?.screens;
  if (!Array.isArray(screens) || screens.length < 2 || !screens.every(isHttps) || new Set(screens.map((u) => new URL(u).origin)).size !== 1) {
    problems.push("screens must list at least two https pages of one origin");
  }
  const task = config?.task;
  if (!isHttps(task?.url) || typeof task?.audience !== "string" || task.audience.trim() === "") {
    problems.push("task needs an https url and an audience");
  }
  if (problems.length > 0) throw new SmokeConfigError(problems.join("\n"));
  return { sites: sites.map((s) => ({ label: s.label, url: s.url })), screens: [...screens], task: { url: task.url, audience: task.audience } };
}

// Every smoke log line goes through say() or sayError(): the scrubber removes the origin of every configured
// host (www. variants and hosts learned from redirects too) and replaces each private string (the hosts and the
// .local/private.json deny) with <private>. The main sets it once the config is loaded; until then it changes
// nothing.
let scrub = makeScrubber();
const say = (text) => console.log(scrub(text));
const sayError = (text) => console.error(scrub(text));
// Per site. Heavy pages with the keyboard, reflow and text spacing passes took 135 s on a loaded machine, so 180 s left too little margin;
// the motion recording (capped at 90 s as a whole) adds up to that much again, so 360 s.
const TIMEOUT_MS = 360_000;
const LEVELS = ["fail", "hint", "break", "pass"];
// The line a run stopped at TIMEOUT_MS leaves. A slow run is a failure, so this line never reads as a network
// problem (unreachable), unlike a page open that timed out.
export const runTimedOut = (ms) => `The run took longer than ${ms} ms and was stopped.`;

// Motion: recorded at the first width of the run only, and on these sites (neither is local) the
// recorder only hovers, focuses and scrolls, never clicks.
export const MOTION_CHECKS = [
  (result) => {
    const m = result?.measures?.[0]?.motion;
    return m && typeof m === "object" && Array.isArray(m.steps)
      ? null
      : `the first measure has no motion report with steps (errors: ${JSON.stringify(result?.measures?.[0]?.errors ?? null)})`;
  },
  (result) => {
    const bad = (result?.measures ?? []).slice(1).find((m) => m?.motion != null);
    return bad ? `a measure after the first width has a motion report (width ${bad.width})` : null;
  },
  (result) => {
    const step = (result?.measures?.[0]?.motion?.steps ?? []).find((s) => s?.kind === "click");
    return step ? `a motion step clicked on a site that is not local: ${JSON.stringify(step)}` : null;
  },
  (result) => {
    const first = result?.measures?.[0]?.width;
    const bad = (result?.findings ?? []).find((f) => f?.area === "motion" && f.width !== first);
    return bad ? `a motion finding is not at the first width ${first}: ${JSON.stringify(bad)}` : null;
  },
  (result) => {
    const motion = (result?.areas ?? []).find((a) => a.area === "motion");
    return motion && motion.measured > 0 ? null : "areas has no motion entry with measured > 0";
  },
];

// Content: every width runs the extreme cases on a script-free copy, where nothing leaves but GET for
// styles, fonts and images (tested offline in the extreme tests); here, that each width has the report and counts every
// blocked request by type.
export const CONTENT_CHECKS = [
  (result) => {
    const bad = (result?.measures ?? []).find((m) => !m?.extreme || typeof m.extreme.cases !== "object" || m.extreme.cases === null || typeof m.extreme.requests !== "object" || m.extreme.requests === null);
    return bad ? `the measure at width ${bad?.width} has no extreme report with cases and requests (errors: ${JSON.stringify(bad?.errors ?? null)})` : null;
  },
  (result) => {
    for (const m of result?.measures ?? []) {
      const r = m?.extreme?.requests;
      if (!r) continue;
      const byType = Object.values(r.byType ?? {}).reduce((s, n) => s + n, 0);
      if (!Number.isFinite(r.sent) || byType !== r.sent) {
        return `the extreme requests at width ${m.width} do not count every blocked request by type: ${r.sent} blocked, ${byType} by type`;
      }
    }
    return null;
  },
  (result) => {
    const content = (result?.areas ?? []).find((a) => a.area === "content");
    return content && content.measured > 0 ? null : "areas has no content entry with measured > 0";
  },
];

// ---- chart checks (the data area). A page with no chart is the expected reading on most sites: charts
// is then an empty list, never null.
export const CHART_CHECKS = [
  (result) => {
    const bad = (result?.measures ?? []).find((m) => !m || !m.chart || typeof m.chart !== "object" || !Array.isArray(m.chart.charts));
    return bad ? `a measure at width ${bad?.width} has no chart report with a charts list (errors: ${JSON.stringify(bad?.errors ?? null)})` : null;
  },
  (result) => {
    const data = (result?.areas ?? []).find((a) => a.area === "data");
    return data && data.measured > 0 ? null : "areas has no data entry with measured > 0";
  },
  (result) => {
    const bad = (result?.findings ?? []).find((f) => String(f?.ruleId).startsWith("DR") && f.area === "data" && typeof f.width !== "number");
    return bad ? `a chart finding has no width: ${JSON.stringify(bad)}` : null;
  },
];

// The chart measure's seconds per width for the log, or null when no measure has a chart report.
export function chartSeconds(result) {
  const parts = (result?.measures ?? []).filter((m) => m?.chart && Number.isFinite(m.chart.elapsedMs)).map((m) => `${(m.chart.elapsedMs / 1000).toFixed(1)} s at ${m.width}`);
  return parts.length ? `chart measured in ${parts.join(", ")}` : null;
}
// ---- end chart checks ----

// Each check returns null when the result is fine, or a failure message.
export const SHAPE_CHECKS = [
  (result) =>
    Array.isArray(result?.findings) && result.findings.length > 0
      ? null
      : "findings is not a non-empty array",
  (result) => {
    const bad = (result?.findings ?? []).find(
      (f) => !f || typeof f.ruleId !== "string" || !f.ruleId || !LEVELS.includes(f.level) || typeof f.width !== "number",
    );
    return bad ? `malformed finding: ${JSON.stringify(bad)}` : null;
  },
  (result) => {
    const known = new Set((result?.areas ?? []).map((a) => a.area));
    const bad = (result?.findings ?? []).find((f) => !known.has(f.area));
    return bad ? `finding whose area is not in result.areas: ${JSON.stringify(bad)}` : null;
  },
  (result) => {
    const color = (result?.areas ?? []).find((a) => a.area === "color");
    return color && color.measured > 0 ? null : "areas has no color entry with measured > 0";
  },
  (result) => {
    const type = (result?.areas ?? []).find((a) => a.area === "typography");
    return type && type.measured > 0 ? null : "areas has no typography entry with measured > 0";
  },
  (result) => {
    const a11y = (result?.areas ?? []).find((a) => a.area === "accessibility");
    return a11y && a11y.measured > 0 ? null : "areas has no accessibility entry with measured > 0";
  },
  (result) =>
    (result?.findings ?? []).some((f) => f.area === "accessibility") ? null : "no finding with area accessibility",
  (result) => {
    const ui = (result?.areas ?? []).find((a) => a.area === "ui");
    return ui && ui.measured > 0 ? null : "areas has no ui entry with measured > 0";
  },
  (result) => {
    const bad = (result?.measures ?? []).find((m) => !m || m.layout == null || m.rhythm == null);
    return bad ? `a measure at width ${bad?.width} has no layout or no rhythm report (errors: ${JSON.stringify(bad?.errors ?? null)})` : null;
  },
  (result) => (Array.isArray(result?.projectProblems) ? null : "projectProblems is not an array"),
  (result) => (Array.isArray(result?.effects) && result.effects.length === 0 ? null : "effects is not an empty array (the smoke folder has no LAZULI.md)"),
  (result) => (Array.isArray(result?.unappliedBreaks) ? null : "unappliedBreaks is not an array"),
  (result) =>
    result?.mode === null && Array.isArray(result.goals) && result.goals.length === 0
      ? null
      : "mode is not null or goals is not an empty array (the smoke folder has no LAZULI.md)",
  (result) => (Array.isArray(result?.screens) && result.screens.length === 1 ? null : "screens is not an array of one (one target was given)"),
  (result) => (Array.isArray(result?.siteMeasures) && result.siteMeasures.length === 0 ? null : "siteMeasures is not an empty array (one target was given)"),
  (result) => {
    const bad = (result?.measures ?? []).find((m) => !m || m.states == null);
    return bad ? `a measure at width ${bad?.width} has no states report (errors: ${JSON.stringify(bad?.errors ?? null)})` : null;
  },
  ...MOTION_CHECKS,
  ...CONTENT_CHECKS,
  ...CHART_CHECKS,
  // No test site has a real form yet, so field checks are covered by fixtures only; here only the report.
  (result) => {
    const bad = (result?.measures ?? []).find((m) => !m || m.forms == null);
    return bad ? `not every measures entry has a non-null forms report (width ${bad?.width}, errors: ${JSON.stringify(bad?.errors ?? null)})` : null;
  },
];

// The site run: check-design over the configured screens, --area ui,content, one width. count is the number
// of screens passed in.
export const siteChecks = (count) => [
  (result) => (Array.isArray(result?.screens) && result.screens.length === count ? null : `screens is not an array of ${count}`),
  (result) =>
    Array.isArray(result?.siteMeasures) && result.siteMeasures.length > 0 && result.siteMeasures.every((m) => m && m.coherence != null)
      ? null
      : `a site measure has no coherence report (errors: ${JSON.stringify((result?.siteMeasures ?? []).map((m) => m?.errors ?? null))})`,
  (result) => {
    const bad = (result?.findings ?? []).find((f) => Array.isArray(f?.screens) && f.area !== "ui" && f.area !== "content");
    return bad ? `a finding across screens is not in the ui or content area: ${JSON.stringify(bad)}` : null;
  },
  (result) => {
    const first = result?.siteMeasures?.[0];
    return first?.terms && typeof first.terms === "object" && Array.isArray(first.terms.destinations)
      ? null
      : `the first site measure has no terms report with destinations (errors: ${JSON.stringify(first?.errors ?? null)})`;
  },
];

// A screen that could not be opened for a network error or a timeout is a network problem (exit 3), not a
// failed check, as on the single-page path. Any other open error is left to the checks (exit 1). Returns
// the network error or null.
export function unopenedScreen(result) {
  for (const m of result?.siteMeasures ?? []) {
    for (const e of Object.values(m?.errors ?? {})) {
      const text = String(e);
      if (/^Screen .+ could not be opened:/.test(text) && /net::ERR_|Timeout/.test(text)) return text;
    }
  }
  return null;
}

// A page removed from the live site answers 404 and would still open as a screen, so each screen is fetched
// first (GET, redirects followed, bounded). Returns null when every one answers 2xx, else what went wrong.
const SCREEN_CHECK_MS = 30_000;
export async function unavailableScreen(urls, fetchImpl = fetch, timeoutMs = SCREEN_CHECK_MS) {
  for (const url of urls) {
    try {
      const res = await fetchImpl(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
      if (res.status < 200 || res.status > 299) return `${url} answered HTTP ${res.status}`;
    } catch (err) {
      return `${url} could not be fetched: ${err?.message ?? err}`;
    }
  }
  return null;
}

function run(args, cwd, command = "check-design") {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN, command, ...args], { cwd });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      // On Windows child.kill() leaves the Chrome the CLI started running; kill the whole tree.
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
      else child.kill();
    }, TIMEOUT_MS);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ status: 2, stdout, stderr: `${stderr}${err.message}` });
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status: timedOut ? 2 : status, stdout, stderr: timedOut ? `${stderr}${runTimedOut(TIMEOUT_MS)}` : stderr });
    });
  });
}

// A loader safety refusal (more than five redirects, a public host sending to a private address, a scheme that
// is not http or https, a checkout page) is its own outcome, "refused": the CLI did what it should, but the asset
// was not checked, so it is never hidden as a network problem. It counts as a failure (exit 1).
export const refused = (stderr) => /^Asset could not be loaded: .*: it redirects /m.test(stderr);
// A run that stopped on the network is unreachable (exit 3), not a failure: a page that could not be opened,
// a timeout, or an asset the CLI could not load (a status, ENOTFOUND, ECONNREFUSED and the like).
export const unreachable = (stderr) => !refused(stderr) && (/net::ERR_|Timeout/.test(stderr) || /^Asset could not be loaded: /m.test(stderr));

// Runs check-design with args in an empty folder and applies the checks. label names the run in the output.
// fileChecks (optional) reads files the run wrote, before the folder is removed, and returns failure messages.
async function smokeRun(label, args, checks, fileChecks = null) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-smoke-"));
  const started = Date.now();
  try {
    const { status, stdout, stderr } = await run(args, cwd);
    if (status !== 0 && status !== 1) {
      if (refused(stderr)) {
        sayError(`smoke REFUSED ${label}: the loader refused the asset: ${stderr.trim()}`);
        return "refused";
      }
      if (unreachable(stderr)) {
        say(`smoke: ${label} unreachable`);
        return "unreachable";
      }
      sayError(`smoke FAIL ${label}: exit ${status}: ${stderr.trim()}`);
      return "fail";
    }
    let result;
    try {
      result = JSON.parse(stdout);
    } catch (err) {
      sayError(`smoke FAIL ${label}: stdout is not JSON (${err.message})`);
      return "fail";
    }
    const unopened = unopenedScreen(result);
    if (unopened) {
      say(`smoke: ${label} unreachable (${unopened})`);
      return "unreachable";
    }
    const failures = checks.map((check) => check(result)).filter((m) => typeof m === "string");
    if (fileChecks) failures.push(...(await fileChecks(result)));
    if (failures.length > 0) {
      for (const m of failures) sayError(`smoke FAIL ${label}: ${m}`);
      return "fail";
    }
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    say(`smoke ok ${label}: ${result.findings.length} findings in ${seconds} s`);
    const motion = result.measures?.[0]?.motion;
    if (motion) say(`  motion recorded in ${(motion.elapsedMs / 1000).toFixed(1)} s`);
    for (const m of result.measures ?? []) {
      if (m?.extreme) say(`  extreme content at ${m.width} px in ${(m.extreme.elapsedMs / 1000).toFixed(1)} s`);
    }
    const chart = chartSeconds(result);
    if (chart) say(`  ${chart}`);
    for (const f of result.asset ? result.findings : []) say(`  [${f.level}] ${f.ruleId}: ${f.message}`);
    return "ok";
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

const smokeOne = (site) => smokeRun(site.label, [site.url, "--width", "1440,390", "--json"], SHAPE_CHECKS);
// The screens are named by the label of the configured site of their origin.
async function smokeSite(config) {
  const origin = new URL(config.screens[0]).origin;
  const owner = config.sites.find((s) => new URL(s.url).origin === origin)?.label ?? "the screens";
  const label = `${owner} across ${config.screens.length} screens`;
  const missing = await unavailableScreen(config.screens);
  if (missing) {
    say(`smoke: ${label} unreachable (${missing})`);
    return "unreachable";
  }
  return smokeRun(label, [...config.screens, "--area", "ui,content", "--width", "1440", "--json"], siteChecks(config.screens.length));
}

// The favicon run: check-design --asset on the largest icon each site declares. Asset findings carry the size
// label as their width (a string such as "32 to 16"), so these checks never reuse SHAPE_CHECKS.
export const ASSET_CHECKS = [
  (result) => (result?.asset?.kind === "symbol" ? null : `asset.kind is ${result?.asset?.kind}, not symbol`),
  (result) => {
    const measures = result?.measures ?? [];
    return measures.length === 1 && measures[0]?.symbol != null
      ? null
      : `there is not one measures entry with a non-null symbol report (errors: ${JSON.stringify(measures.map((m) => m?.errors ?? null))})`;
  },
  (result) => {
    const bad = (result?.findings ?? []).find((f) => typeof f?.ruleId !== "string" || !f.ruleId.startsWith("GR"));
    return bad ? `a finding whose ruleId does not start with GR: ${JSON.stringify(bad)}` : null;
  },
];

// The sheet and its blind copy (GR5) exist; the blind copy's lz-<token> folder, outside the run folder, is removed.
async function sheetWritten(result) {
  const written = result?.measures?.[0]?.symbol?.written ?? [];
  const sheet = written.find((f) => path.basename(f) === "symbol-sheet.png");
  if (!sheet) return ["symbol-sheet.png is not in the symbol report's written files"];
  const failures = [];
  await fs.access(sheet).catch(() => failures.push(`symbol-sheet.png is missing at ${sheet}`));
  const blind = result?.asset?.blindSheet;
  if (typeof blind !== "string" || !/^lz-[0-9a-f]{12}$/.test(path.basename(path.dirname(blind)))) {
    failures.push(`asset.blindSheet is not a sheet in an lz-<token> folder: ${blind}`);
  } else {
    await fs.access(blind).catch(() => failures.push(`the blind sheet is missing at ${blind}`));
    await fs.rm(path.dirname(blind), { recursive: true, force: true });
  }
  return failures;
}

const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
const ICON_RELS = ["icon", "apple-touch-icon"];
// The longer side of the largest declared size; "any" (a scalable icon) is above every listed size; no sizes is 0.
function sizeScore(sizes) {
  if (sizes == null) return 0;
  if (/\bany\b/i.test(sizes)) return Infinity;
  let best = 0;
  for (const m of sizes.matchAll(/(\d+)\s*x\s*(\d+)/gi)) best = Math.max(best, Number(m[1]), Number(m[2]));
  return best;
}

// Picks the icon a site declares: a link whose rel has the token icon or apple-touch-icon, the largest by
// sizes, else the first; hrefs are resolved against the page URL and those that are not http(s) (data:,
// javascript:) are skipped and listed. /favicon.ico of the page when no usable icon is declared.
export function pickIcon(html, pageUrl) {
  const skipped = [];
  let best = null;
  for (const [tag] of String(html).matchAll(/<link\b[^>]*>/gi)) {
    const attrs = {};
    for (const m of tag.matchAll(ATTR)) attrs[m[1].toLowerCase()] = (m[2] ?? m[3] ?? m[4] ?? "").replace(/&amp;/g, "&");
    const rels = String(attrs.rel ?? "").toLowerCase().split(/\s+/);
    if (!rels.some((r) => ICON_RELS.includes(r)) || !attrs.href) continue;
    let url;
    try {
      url = new URL(attrs.href.trim(), pageUrl);
    } catch {
      skipped.push(attrs.href);
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      skipped.push(attrs.href);
      continue;
    }
    const score = sizeScore(attrs.sizes);
    if (!best || score > best.score) best = { url: url.href, score };
  }
  return { url: best ? best.url : new URL("/favicon.ico", pageUrl).href, skipped };
}

// The home HTML is fetched with Node fetch (HTML only, bounded as for the screens); the icon and the og:image
// themselves are only ever loaded by the CLI. A home page that cannot be fetched or answers outside 2xx is
// unreachable (3).
async function fetchHome(site) {
  try {
    const res = await fetch(site.url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(SCREEN_CHECK_MS) });
    if (res.status < 200 || res.status > 299) {
      say(`smoke: ${site.label} assets unreachable (the home answered HTTP ${res.status})`);
      return { outcome: "unreachable" };
    }
    if (res.url) scrub.addHost(res.url);
    return { outcome: null, pageUrl: res.url || site.url, html: await res.text() };
  } catch (err) {
    say(`smoke: ${site.label} assets unreachable (the home could not be fetched: ${err?.message ?? err})`);
    return { outcome: "unreachable" };
  }
}

async function smokeAsset(site, { html, pageUrl }) {
  const { url, skipped } = pickIcon(html, pageUrl);
  for (const s of skipped) say(`smoke: ${site.label} favicon: skipped an icon that is not http(s): ${s.slice(0, 60)}`);
  return smokeRun(`${site.label} favicon`, ["--asset", url, "--json"], ASSET_CHECKS, sheetWritten);
}

// The og:image run: check-design --asset <og:image> --size 1200x630 on a raster piece. Its findings carry the
// size label as their width, so these checks never reuse SHAPE_CHECKS.
export const OG_SIZE = "1200x630";
export const PIECE_CHECKS = [
  (result) => (result?.asset?.kind === "piece" ? null : `asset.kind is ${result?.asset?.kind}, not piece`),
  (result) => (result?.asset?.raster === true ? null : "asset.raster is not true"),
  (result) => {
    const measures = result?.measures ?? [];
    return measures.length === 1 && measures[0]?.piece?.natural != null
      ? null
      : `there is not one measures entry with a piece report and a natural size (errors: ${JSON.stringify(measures.map((m) => m?.errors ?? null))})`;
  },
  (result) => {
    const n = (result?.findings ?? []).filter((f) => f?.ruleId === "GR6").length;
    return n === 1 ? null : `there are ${n} GR6 findings, not one`;
  },
];

// The first <meta property="og:image">, resolved against the page URL. url null when there is none or it is
// not http(s); skipped then holds a value that was not http(s).
export function pickOgImage(html, pageUrl) {
  for (const [tag] of String(html).matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = {};
    for (const m of tag.matchAll(ATTR)) attrs[m[1].toLowerCase()] = (m[2] ?? m[3] ?? m[4] ?? "").replace(/&amp;/g, "&");
    if (String(attrs.property ?? "").toLowerCase() !== "og:image" || !attrs.content) continue;
    let url;
    try {
      url = new URL(attrs.content.trim(), pageUrl);
    } catch {
      return { url: null, skipped: attrs.content };
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return { url: null, skipped: attrs.content };
    return { url: url.href, skipped: null };
  }
  return { url: null, skipped: null };
}

// The image type of a URL by the extension of its path (never the query), or null when the path has no image
// extension (none, or a dynamic one such as .php), so the server is asked.
const OG_TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const OG_RUN = ["image/jpeg", "image/png", "image/webp"];
export function ogImageType(url) {
  const m = /\.([a-z0-9]+)$/i.exec(new URL(url).pathname.split("/").pop() ?? "");
  return m ? (OG_TYPES[`.${m[1].toLowerCase()}`] ?? null) : null;
}

// The og:image of the home. A type that is not jpeg, png or webp is skipped and logged, never run; no og:image
// is logged and counts as ok. When the path has no image extension (a Next.js opengraph-image route, a .php),
// the type is asked of the server with one HEAD request through Node fetch: read only, headers only, no body
// read, bounded as for the screens. This extends G15 (Node fetch for the home HTML only) on purpose: without it
// an extensionless GIF or AVIF would run and fail. The image itself is only ever loaded by the CLI. A HEAD that
// answers outside 2xx is skipped with its status (its content type would be the error page's); a HEAD that
// cannot be sent is unreachable (3). No test site hits this branch yet.
async function smokeOgImage(label, html, pageUrl) {
  const { url, skipped } = pickOgImage(html, pageUrl);
  if (skipped) say(`smoke: ${label} og:image: skipped, not http(s): ${skipped.slice(0, 60)}`);
  if (!url) {
    if (!skipped) say(`smoke: ${label} og:image: skipped, the home has none`);
    return "ok";
  }
  let type = ogImageType(url);
  if (type === null) {
    try {
      const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(SCREEN_CHECK_MS) });
      if (!res.ok) {
        say(`smoke: ${label} og:image: skipped, its HEAD answered HTTP ${res.status}`);
        return "ok";
      }
      type = String(res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() || "no content type";
    } catch (err) {
      say(`smoke: ${label} og:image unreachable (${err?.message ?? err})`);
      return "unreachable";
    }
  }
  if (!OG_RUN.includes(type)) {
    say(`smoke: ${label} og:image: skipped, its type is ${type}, not jpeg, png or webp`);
    return "ok";
  }
  return smokeRun(`${label} og:image`, ["--asset", url, "--size", OG_SIZE, "--json"], PIECE_CHECKS, async (result) => {
    const natural = result?.measures?.[0]?.piece?.natural;
    if (natural) say(`  natural size ${natural.width}x${natural.height}`);
    return [];
  });
}

// Per site, the favicon run and the og:image run, from one GET of the home. Returns their outcomes.
async function smokeAssets(sites) {
  const outcomes = [];
  for (const site of sites) {
    const home = await fetchHome(site);
    if (home.outcome) {
      outcomes.push(home.outcome);
      continue;
    }
    outcomes.push(await smokeAsset(site, home));
    outcomes.push(await smokeOgImage(site.label, home.html, home.pageUrl));
  }
  return outcomes;
}

// The simulated task on a real site, read only: map-page maps the home at 390 and the answer chooses the
// first stop action, so record-task closes the task as stopped. map-page --task is never run here, so
// nothing on the site is followed, clicked, typed into or submitted.
// The audience line and the target come from the config.
const taskLazuli = (task) => [
  "# LAZULI.md",
  "",
  "## Audience",
  "",
  task.audience,
  "",
  "## Goals",
  "",
  "- Piece: Home",
  `  - Target: ${task.url}`,
  "  - Understand: what the product does",
  "  - Feel: trust",
  "  - Do: ask for the product",
  "",
].join("\n");
const FORM_KINDS = ["field", "choice", "select"];

// Checks on the step map; each returns null when fine, or a failure message.
export const TASK_MAP_CHECKS = [
  (map) => (Array.isArray(map?.actions) && map.actions.length > 0 ? null : "the step map has no action"),
  (map) => {
    const bad = (map?.actions ?? []).find((a) => (FORM_KINDS.includes(a?.kind) || a?.submits === true) && a.act !== "stop");
    return bad ? `a form control that is not stop: ${JSON.stringify({ id: bad.id, kind: bad.kind, act: bad.act })}` : null;
  },
  (map) => ((map?.actions ?? []).some((a) => a?.act === "stop") ? null : "no stop action to choose"),
];

async function smokeTask(config) {
  const { task } = config;
  const label = `${config.sites.find((s) => s.url === task.url)?.label ?? "the task site"} task`;
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "lazuli-smoke-"));
  const started = Date.now();
  try {
    await fs.writeFile(path.join(cwd, "LAZULI.md"), taskLazuli(task));
    const mapped = await run([task.url, "--piece", "Home", "--width", "390"], cwd, "map-page");
    if (mapped.status !== 0) {
      if (/net::ERR_|Timeout/.test(mapped.stderr)) {
        say(`smoke: ${label} unreachable`);
        return "unreachable";
      }
      sayError(`smoke FAIL ${label}: map-page exit ${mapped.status}: ${mapped.stderr.trim()}`);
      return "fail";
    }
    const id = /^Task (\S+), step 1:/m.exec(mapped.stdout)?.[1];
    const keys = await fs.readdir(path.join(cwd, ".lazuli", "tasks")).catch(() => []);
    const dir = id && keys.length === 1 ? path.join(cwd, ".lazuli", "tasks", keys[0], id) : null;
    if (!dir) {
      sayError(`smoke FAIL ${label}: no task folder for the printed task id (${mapped.stdout.trim()})`);
      return "fail";
    }
    const failures = [];
    for (const f of ["step-1.png", "step-1-marked.png"]) {
      await fs.access(path.join(dir, f)).catch(() => failures.push(`${f} is missing`));
    }
    const map = JSON.parse(await fs.readFile(path.join(dir, "step-1.json"), "utf8"));
    failures.push(...TASK_MAP_CHECKS.map((check) => check(map)).filter((m) => typeof m === "string"));
    if (failures.length > 0) {
      for (const m of failures) sayError(`smoke FAIL ${label}: ${m}`);
      return "fail";
    }
    const stop = map.actions.find((a) => a.act === "stop");
    const answer = { taskId: id, step: 1, tester: "smoke run", chose: stop.id, considered: [], hesitated: false, hesitation: "", why: "the smoke run chooses the first stop action", outcome: "continue", remembered: "" };
    await fs.writeFile(path.join(cwd, "answer.json"), JSON.stringify(answer));
    const recorded = await run(["--file", "answer.json"], cwd, "record-task");
    if (recorded.status !== 0 || !recorded.stdout.includes("stopped after 1 step;")) {
      sayError(`smoke FAIL ${label}: record-task exit ${recorded.status}: ${recorded.stdout.trim()} ${recorded.stderr.trim()}`);
      return "fail";
    }
    const files = await fs.readdir(path.join(cwd, ".lazuli", "records"));
    const records = files.length === 1 ? JSON.parse(await fs.readFile(path.join(cwd, ".lazuli", "records", files[0]), "utf8")).records : [];
    const tasks = records.filter((r) => r.kind === "task");
    if (tasks.length !== 1) {
      sayError(`smoke FAIL ${label}: the records file holds ${tasks.length} task records, not one`);
      return "fail";
    }
    const acts = {};
    for (const a of map.actions) acts[a.act] = (acts[a.act] ?? 0) + 1;
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    say(`smoke ok ${label}: ${map.actions.length} actions (${Object.entries(acts).map(([k, v]) => `${k} ${v}`).join(", ")}), closed stopped in ${seconds} s`);
    return "ok";
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

async function main() {
  let config;
  try {
    config = await loadSmokeConfig();
  } catch (err) {
    if (!(err instanceof SmokeConfigError)) throw err;
    sayError(err.message);
    process.exitCode = 2;
    return;
  }
  scrub = makeScrubber({ urls: configUrls(config), deny: await readDeny(ROOT) });
  const outcomes = [];
  for (const site of config.sites) outcomes.push(await smokeOne(site));
  outcomes.push(await smokeSite(config));
  outcomes.push(...(await smokeAssets(config.sites)));
  outcomes.push(await smokeTask(config));
  if (outcomes.includes("fail") || outcomes.includes("refused")) process.exitCode = 1;
  else if (outcomes.includes("unreachable")) process.exitCode = 3;
  else process.exitCode = 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
