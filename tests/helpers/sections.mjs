// What the section test files share: the page that holds one section in one layout alone (as visual-check builds
// it), a browser context opened on it, the data-element names of some markup, and the run of the default layout
// through check-design on Swiss at 1440. The per-look and per-width hint runs live in scripts/visual-check.mjs --hints.
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { checkDesign } from "../../src/commands/check-design.mjs";
import { unlistedHints } from "../../src/components/load.mjs";
import { itemElements, itemScripts } from "../../src/commands/show-catalog.mjs";
import { KIT_RULES_DIR, loadKit } from "../../src/rules/load.mjs";
import { barePage, copyFonts, lazuliMdFor, presetLook } from "../../scripts/look-pages.mjs";
import { sharedBrowser } from "./browser.mjs";

// Every area but motion: a section page holds no motion of its own to record.
const STILL_AREAS = (await loadKit({ dirs: [KIT_RULES_DIR] })).areas.map((a) => a.area).filter((a) => a !== "motion");

// The names of the elements some markup marks with data-element, each once.
export const dataElements = (html) => [...new Set([...html.matchAll(/data-element="([a-z0-9-]+)"/g)].map((m) => m[1]))];

// The item with one layout's markup or CSS replaced; the layout keeps the elements it uses.
export function withLayout(item, layoutId, { html, css }) {
  const l = item.layouts.find((x) => x.id === layoutId);
  const swapped = Object.defineProperty({ ...l, html: html ?? l.html, css: css ?? l.css }, "uses", { value: l.uses ?? [], enumerable: false });
  return { ...item, layouts: item.layouts.map((x) => (x === l ? swapped : x)) };
}

// pageFor(item, layoutId, options) for pages written in dir: the URL of a page holding the item in that layout, in a
// preset look and a scheme, with the scripts of its elements. html or css replace the layout's own; swap is a list of
// [from, to] replacements made on the written page.
export function pagesIn(dir) {
  let pages = 0;
  return async function pageFor(item, layoutId, { theme = "light", look = "Swiss", html, css, swap = [] } = {}) {
    const one = html === undefined && css === undefined ? item : withLayout(item, layoutId, { html, css });
    let page = await barePage({ item: one, layout: layoutId, look: await presetLook(look), theme, rel: "./", scripts: await itemScripts(itemElements(item)) });
    for (const [from, to] of swap) page = page.replace(from, to);
    const file = join(dir, `${item.id}--${layoutId}--${look}--${theme}--${++pages}.html`);
    await writeFile(file, page);
    return pathToFileURL(file).href;
  };
}

// A new context on the shared browser at the given viewport, the page loaded and its fonts ready; errors collects
// every page error and console error.
export async function open(url, { width = 1440, height = 900, js = true, reducedMotion = "no-preference" } = {}) {
  const context = await (await sharedBrowser()).newContext({ viewport: { width, height }, javaScriptEnabled: js, reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

// The default layout of a section through check-design on Swiss at 1440, light, in a folder of its own under dir:
// the fails, the norms left unchecked and the hints the section does not list (each as "rule: message").
export async function defaultOnSwiss(dir, item) {
  const folder = await mkdtemp(join(dir, `${item.id}-swiss-`));
  await copyFonts(folder);
  await writeFile(join(folder, "LAZULI.md"), await lazuliMdFor("Swiss"));
  const file = join(folder, `${item.id}.html`);
  await writeFile(file, await barePage({ item, layout: item.layouts[0].id, look: await presetLook("Swiss"), theme: "light", rel: "./", scripts: await itemScripts(itemElements(item)) }));
  const r = await checkDesign({ target: file, cwd: folder, widths: [1440], browser: await sharedBrowser(), areas: STILL_AREAS, sheets: false, out: join(folder, "report.json") });
  const line = (f) => `${f.ruleId}: ${f.message}`;
  return {
    file,
    fails: r.findings.filter((f) => f.level === "fail").map(line),
    unchecked: r.uncheckedNorms,
    unlisted: [...new Set(unlistedHints(r.findings, item.expected.hint).map(line))],
  };
}
