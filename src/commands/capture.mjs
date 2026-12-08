import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VIEWPORT_HEIGHT, backToTop, openBrowser, openTarget, resolveTarget } from "../browser.mjs";
import { FRAME_WIDTHS } from "../options-app/decision.mjs";
import { ASSET_RUN_CAP_MS, loadAssetBytes, withinCap } from "../measure/asset.mjs";
import { readLazuliMd } from "../project/lazuli-md.mjs";
import { makeBlindFolder } from "../project/blind.mjs";
import { PAGE_REPORT } from "./check-design.mjs";
import { matchGoals, sameTarget, targetKey } from "../project/match.mjs";
import { readRecords } from "../project/records.mjs";
import { pageTiles } from "../measure/tiles.mjs";

// The tallest single screenshot taken (a technical limit): a taller page is shot in tiles of this height
// (src/measure/tiles.mjs), by capture and by the color measurer.
export const FULL_PAGE_CAP_PX = 10000;
export const FULL_PAGE_CAP_WIDTH_PX = 4000;

const norm = (s) => String(s ?? "").trim().toLowerCase();
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// UTC time as YYYYMMDDTHHmmssSSSZ.
export function makeCaptureId(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(".", "");
}

// A new folder under parent named by the time (makeCaptureId). The leaf is created without recursive,
// so a folder made in the same millisecond moves to the next one.
export async function makeStampedDir(parent) {
  await fs.mkdir(parent, { recursive: true });
  for (let at = Date.now(); ; at += 1) {
    const now = new Date(at);
    const id = makeCaptureId(now);
    const dir = path.join(parent, id);
    try {
      await fs.mkdir(dir);
      return { id, dir, now };
    } catch (err) {
      if (err?.code !== "EEXIST") {
        throw err;
      }
    }
  }
}

// The clip of a full-page screenshot, capped at FULL_PAGE_CAP_PX tall and FULL_PAGE_CAP_WIDTH_PX wide,
// and a note for each cap that cut the page.
export async function fullPageClip(page, width) {
  const size = await page.evaluate(() => ({
    w: Math.max(document.documentElement.scrollWidth, innerWidth),
    h: Math.max(document.documentElement.scrollHeight, innerHeight),
  }));
  const clipWidth = Math.min(size.w, FULL_PAGE_CAP_WIDTH_PX);
  const clipHeight = Math.min(size.h, FULL_PAGE_CAP_PX);
  const notes = [];
  if (clipHeight < size.h) {
    notes.push(`The full capture at ${width} px stops at ${FULL_PAGE_CAP_PX} px; the page is ${size.h} px tall.`);
  }
  if (clipWidth < size.w) {
    notes.push(`The full capture at ${width} px stops at ${FULL_PAGE_CAP_WIDTH_PX} px wide; the page is ${size.w} px wide.`);
  }
  return { clip: { x: 0, y: 0, width: clipWidth, height: clipHeight }, notes };
}

// An .svg target (a symbol) is not opened as a document: its bytes are drawn through an <img> on a fixed
// canvas, the viewport, in a context that aborts every request, so no script in it runs and nothing is fetched.
// The canvas is split into a white half and a black half with the same symbol on each (the two grounds of GR4
// and symbol-sheet.png), so a light symbol made for dark grounds still shows. It does not scroll, so its
// viewport shot stands for the full page too.
const isSvgUrl = (url) => /\.svg$/i.test(new URL(url).pathname);
const svgCanvas = (src) =>
  `<!doctype html><html><head><style>html,body{margin:0;height:100%}` +
  `body{display:flex}.half{flex:1;display:flex;align-items:center;justify-content:center}` +
  `.half img{width:40vw;height:80vh;object-fit:contain;display:block}</style></head><body>` +
  `<div class="half" style="background:#ffffff"><img alt="" src="${src}"></div>` +
  `<div class="half" style="background:#000000"><img alt="" src="${src}"></div></body></html>`;

async function shootSvg(browser, src, width, file, capMs) {
  const context = await browser.newContext({ viewport: { width, height: VIEWPORT_HEIGHT }, deviceScaleFactor: 1 });
  await withinCap(context, capMs, `The SVG capture at ${width} px`, async () => {
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(svgCanvas(src));
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    await page.screenshot({ path: file, type: "png" });
  });
}

async function readReportOf(cwd, target, name = "report.json") {
  const file = path.join(cwd, ".lazuli", name);
  let text;
  try {
    text = await fs.readFile(file, "utf8");
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(text);
    return typeof parsed?.target === "string" && sameTarget(parsed.target, target, cwd) ? text : null;
  } catch {
    return null;
  }
}

// The blind prompt. It names images only: nothing of the project's goals, idea, decisions or breaks.
function firstLookText(manifest) {
  const lines = manifest.widths.map((w) => `- ${w} px: ${manifest.blind.images[String(w)]}`);
  return [
    "# First look",
    "",
    "Open only the images listed here, one at a time, and answer from what you see in each. Do not open any other file: this is a blind test, and knowing what the page is meant to do spoils it.",
    "",
    ...lines,
    "",
    "For each image answer three questions in a few words:",
    "1. What is this about?",
    "2. What is the main action, the one thing this screen wants you to do?",
    "3. What does it feel like?",
    "",
    "Return only this JSON:",
    `{"captureId": "${manifest.captureId}", "reader": "<who read it>", "answers": [{"width": <w>, "about": "", "mainAction": "", "feeling": ""}]}`,
    "",
  ].join("\n");
}

// The simulated tasks recorded for this page, newest first: counts and the tester's words, never the
// names of what was chosen (page text). A recorded task is context for the reviewer, not a check.
function tasksText(tasks) {
  const lines = ["## Simulated tasks", ""];
  if (tasks === null) {
    return [...lines, "The records file of this page could not be read, so no simulated task is listed.", ""];
  }
  if (tasks.length === 0) {
    return [...lines, "No simulated task is recorded for this page.", ""];
  }
  for (const r of [...tasks].reverse()) {
    const d = r.data ?? {};
    const steps = Array.isArray(d.steps) ? d.steps : [];
    const c = d.counts ?? {};
    const hes = steps.filter((s) => s?.hesitated);
    lines.push(
      `- ${r.at}, piece ${oneLine(d.piece)}: "${oneLine(d.task)}"`,
      `  - Tester: ${oneLine(d.tester) === "" ? "not given" : oneLine(d.tester)}`,
      `  - Outcome: ${d.outcome}${d.reason ? ` (${oneLine(d.reason)})` : ""}`,
      `  - Counts: ${plural(c.steps ?? 0, "step")}, ${plural(c.hesitations ?? 0, "hesitation")}, ${plural(c.scrolls ?? 0, "scroll")}`,
      `  - Hesitations: ${hes.length === 0 ? "none" : hes.map((s) => `step ${s.step}: "${oneLine(s.hesitation)}"`).join("; ")}`,
      `  - Remembered: ${oneLine(d.remembered) === "" ? "nothing" : `"${oneLine(d.remembered)}"`}`,
    );
  }
  lines.push("");
  return lines;
}

// The reviewer packet: declared effects, captures and measures. Never the Decisions log.
function reviewText(manifest, md, goals, tasks) {
  const pieces = new Set(goals.map((g) => norm(g.piece)));
  const breaks = (md?.breaks ?? []).filter((b) => pieces.has(norm(b.piece)) && b.status !== "superseded");
  const lines = ["# Review packet", "", `Target: ${oneLine(manifest.target)}`, `Capture: ${manifest.captureId}`, "", "## Idea", "", md?.idea ? oneLine(md.idea) : "No idea is written for this project.", "", "## Goals for this page", ""];
  if (goals.length === 0) {
    lines.push("No goal is written for this page.", "");
  }
  for (const g of goals) {
    lines.push(`- Piece: ${g.piece}`, `  - Understand: ${oneLine(g.understand)}`, `  - Feel: ${oneLine(g.feel)}`, `  - Do: ${oneLine(g.do)}`);
    // The rhythm map, so the reviewer can judge the sequence. Only here: the first look stays blind.
    if (g.rhythm?.length) {
      lines.push(`  - Rhythm: ${g.rhythm.join(", ")}`);
    }
    for (const w of g.rhythmByWidth ?? []) {
      lines.push(`  - Rhythm up to ${w.upTo}: ${w.beats.join(", ")}`);
    }
  }
  if (goals.length > 0) {
    lines.push("");
  }
  lines.push("## Breaks on these pieces", "");
  if (breaks.length === 0) {
    lines.push("None.", "");
  }
  for (const b of breaks) {
    lines.push(`- Rule: ${b.rule}`, `  - Piece: ${b.piece}`, `  - Effect: ${oneLine(b.effect)}`, `  - Status: ${b.status ?? "no status"}`);
  }
  if (breaks.length > 0) {
    lines.push("");
  }
  lines.push("## Captures", "");
  for (const w of manifest.widths) {
    // A 1.0.0 capture.json has no fullTiles: its one full image is the whole list.
    const tiles = manifest.fullTiles?.[String(w)] ?? [manifest.full[String(w)]];
    if (tiles.length === 1) {
      lines.push(`- ${w} px, full page: ${path.join(manifest.dir, tiles[0])}`);
    } else {
      lines.push(`- ${w} px, full page in ${tiles.length} tiles, top to bottom:`, ...tiles.map((t) => `  - ${path.join(manifest.dir, t)}`));
    }
  }
  if (manifest.notes.length > 0) {
    lines.push("", ...manifest.notes.map((n) => `Note: ${n}`));
  }
  lines.push("", "## Measures", "");
  lines.push(manifest.report ? `Report: ${path.join(manifest.dir, manifest.report)}` : "No report for this page. Run check-design on it first to have one.", "");
  if (manifest.pageReport) lines.push(`Page report (text contrast and type, read before --asset): ${path.join(manifest.dir, manifest.pageReport)}`, "");
  lines.push("## First look", "", "First-look answers: first-look.json in this folder (written by record-first-look; review only after it exists).", "");
  lines.push(...tasksText(tasks));
  lines.push(
    "## Verdict",
    "",
    "Return only this JSON:",
    `{"captureId": "${manifest.captureId}", "reviewer": "<who reviewed>", "verdict": "redo|fix|approve", "idea": "shown|missing|none", "goals": [{"piece": "<piece>", "understand": "met|partly|missed", "feel": "met|partly|missed", "do": "met|partly|missed", "evidence": "<quote from the first look or the report>"}], "fixes": ["<one change per item>"]}`,
    "",
    "- verdict: redo, fix or approve.",
    "- idea: shown when the capture carries the idea, missing when it does not, none when no idea is written.",
    "- goals: one item per goal listed above; understand, feel and do each met, partly or missed.",
    "- fixes: one change per item.",
    "",
  );
  return lines.join("\n");
}

// frames (capture --wait): the first view is also shot in the dark scheme at 1440, 768 and 390 (those widths join the
// asked ones), and capture.json gets frames ({ <width>: { light, dark, darkSame, note, lines } }, paths relative to the
// capture folder; dark is the light picture when the page does not change in the dark scheme), which the review app shows.
export async function capture({ target, widths: askedWidths = [1440, 768, 390], cwd = process.cwd(), browser: givenBrowser, capMs = ASSET_RUN_CAP_MS, frames: withFrames = false } = {}) {
  const widths = [...new Set(withFrames ? [...askedWidths, ...FRAME_WIDTHS] : askedWidths)];
  const frames = {};
  const root = path.resolve(cwd);
  const url = resolveTarget(target, root); // a missing local file fails here, before any browser starts
  const key = targetKey(target, root);
  const parent = path.join(root, ".lazuli", "captures", key);

  let targetFile = null;
  let targetMtimeMs = null;
  if (url.startsWith("file:")) {
    targetFile = fileURLToPath(url);
    targetMtimeMs = (await fs.stat(targetFile)).mtimeMs;
  }

  const md = await readLazuliMd(root);
  const goals = matchGoals(md, target, root);
  const reportText = await readReportOf(root, target);
  // With an --asset report, the page report check-design --asset kept beside it (a piece's text contrast and type).
  const pageReportText = reportText !== null && JSON.parse(reportText).asset ? await readReportOf(root, target, PAGE_REPORT) : null;

  const browser = givenBrowser ?? (await openBrowser());
  let now;
  let captureId;
  let dir;
  const first = {};
  const full = {};
  const fullTiles = {};
  const notes = [];
  try {
    // A missing or unloadable SVG fails here, before the capture folder is made.
    const svgSrc = isSvgUrl(url) ? `data:image/svg+xml;base64,${(await loadAssetBytes({ target, url, ext: ".svg" }, browser)).bytes.toString("base64")}` : null;
    ({ id: captureId, dir, now } = await makeStampedDir(parent));
    for (const width of widths) {
      if (svgSrc !== null) {
        first[String(width)] = `first-${width}.png`;
        full[String(width)] = `full-${width}.png`;
        await shootSvg(browser, svgSrc, width, path.join(dir, first[String(width)]), capMs);
        await fs.copyFile(path.join(dir, first[String(width)]), path.join(dir, full[String(width)]));
        fullTiles[String(width)] = [full[String(width)]];
        // A symbol is drawn on white and on black already; it has no dark version of its own.
        if (withFrames) frames[String(width)] = { light: first[String(width)], dark: first[String(width)], darkSame: true, note: null, lines: [] };
        notes.push(`The target is an SVG: it was drawn through an image on white and on black on a ${width}x${VIEWPORT_HEIGHT} canvas, viewport only, and no script in it ran.`);
        continue;
      }
      const page = await openTarget(browser, target, width, { cwd: root });
      try {
        const viewport = page.viewportSize();
        first[String(width)] = `first-${width}.png`;
        await page.screenshot({ path: path.join(dir, first[String(width)]), type: "png", clip: { x: 0, y: 0, width: viewport.width, height: viewport.height } });
        const { tiles, notes: cut } = await pageTiles(page, width);
        notes.push(...cut);
        // The first tile keeps the 1.0.0 name, so readers of full[<w>] still find the top of the page.
        const names = tiles.map((_, i) => (i === 0 ? `full-${width}.png` : `full-${width}-${i + 1}.png`));
        for (const [i, clip] of tiles.entries()) {
          await page.screenshot({ path: path.join(dir, names[i]), type: "png", fullPage: true, clip });
        }
        full[String(width)] = names[0];
        fullTiles[String(width)] = names;
        if (withFrames) {
          // The dark first view, kept only when it differs from a light one taken the same way (animations stopped in
          // both, so a moving part does not count as a dark version), as render-options does.
          await backToTop(page);
          const clip = { x: 0, y: 0, width: viewport.width, height: viewport.height };
          const lightStill = await page.screenshot({ clip, animations: "disabled" });
          await page.emulateMedia({ colorScheme: "dark" });
          const darkStill = await page.screenshot({ clip, animations: "disabled" });
          const darkSame = darkStill.equals(lightStill);
          const dark = darkSame ? first[String(width)] : `first-${width}-dark.png`;
          if (!darkSame) await fs.writeFile(path.join(dir, dark), darkStill);
          frames[String(width)] = { light: first[String(width)], dark, darkSame, note: null, lines: [] };
        }
      } finally {
        await page.context().close();
      }
    }
  } finally {
    if (!givenBrowser) {
      await browser.close();
    }
  }

  let report = null;
  if (reportText !== null) {
    report = "report.json";
    await fs.writeFile(path.join(dir, report), reportText);
  }
  let pageReport = null;
  if (pageReportText !== null) {
    pageReport = PAGE_REPORT;
    await fs.writeFile(path.join(dir, pageReport), pageReportText);
  }
  // The blind first look lives in its own opaque folder: neutral file names, no project, page key or host in its path.
  const { token, dir: blindDir } = await makeBlindFolder(root);
  const blindImages = {};
  for (const [i, w] of widths.entries()) {
    const copy = path.join(blindDir, `${i + 1}.png`);
    await fs.copyFile(path.join(dir, first[String(w)]), copy);
    blindImages[String(w)] = copy;
  }
  const blind = { token, dir: blindDir, prompt: path.join(blindDir, "first-look.md"), images: blindImages };
  const manifest = { target, key, captureId, capturedAt: now.toISOString(), widths, first, full, fullTiles, ...(withFrames ? { frames } : {}), targetMtimeMs, targetFile, report, ...(pageReport ? { pageReport } : {}), notes, dir, blind };
  // capture.json keeps paths relative to the project where it can; blind.dir is outside the project on purpose.
  const inside = (p) => (p !== null && !path.relative(root, p).startsWith("..") && !path.isAbsolute(path.relative(root, p)) ? path.relative(root, p) : p);
  await fs.writeFile(path.join(dir, "capture.json"), JSON.stringify({ ...manifest, dir: inside(dir), targetFile: inside(targetFile) }, null, 2));
  await fs.writeFile(blind.prompt, firstLookText(manifest));
  let tasks;
  try {
    tasks = (await readRecords(root, target)).filter((r) => r.kind === "task");
  } catch {
    tasks = null;
  }
  await fs.writeFile(path.join(dir, "review.md"), reviewText(manifest, md, goals, tasks));
  return manifest;
}
