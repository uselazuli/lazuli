#!/usr/bin/env node
// Contact sheets of a lot of the catalog, to look at: every element of the lot in Swiss, Studio and Circuit, every
// section in Atelier, Brut and Kinetic, each as its catalog block (every form or layout, with the command that adds
// it), at 1440 and 390 px, light and dark, as PNGs plus one index.html that shows them side by side. The first lot
// holds no element or section: its sheet is one token swatch page per preset and Classic (color, type, shape, depth,
// density, motion and texture), with every element of the components folder in its forms on each, and the motion
// runtime page at rest. Pages are rendered with reduced motion, so every frame is the resting state.
// Lot I holds the recipes: each one as a sample page (its sections in order, each in its default layout, the optional
// ones marked) in the three looks suggest-look --recipe proposes to a new person, an empty history and RECIPE_SEED,
// which the sheet prints.
// It is a review aid and runs outside npm test.
//   node scripts/contact-sheet.mjs --lot <A-I> --out <dir> [--components <dir>]
// --components reads the elements and sections of another folder (the synthetic sample, for one).
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openBrowser } from "../src/browser.mjs";
import { withDeps } from "../src/components/load.mjs";
import { kitLook } from "../src/look/load.mjs";
import { CATALOG_CSS, blockHtml, catalogCopy, escape, findRecipe, itemCss, itemElements, itemScripts, pageHtml, recipePage } from "../src/commands/show-catalog.mjs";
import { loadRecipes } from "../src/components/recipes.mjs";
import { axisValues } from "../src/look/choose.mjs";
import { suggestLook } from "../src/commands/suggest-look.mjs";
import { ELEMENT_LOOKS, LOTS, SCHEMES, SECTION_LOOKS, axesLook, copyFonts, fontCss, lazuliMdFor, loadItems, lotItems, presetLook } from "./look-pages.mjs";

const WIDTHS = [1440, 390];
const HEIGHTS = { 1440: 900, 390: 844 };
const RUNTIME_PAGE = fileURLToPath(new URL("../tests/fixtures/runtime/runtime.html", import.meta.url));

const SHEET_CSS = `
.lzs { display: grid; gap: calc(var(--lz-space) * 3); padding: calc(var(--lz-space) * 3) clamp(var(--lz-space), 4vw, calc(var(--lz-space) * 4)) calc(var(--lz-space) * 4); }
.lzs-part { display: grid; gap: calc(var(--lz-space) * 1.5); }
.lzs-part > h2 { margin: 0; padding-bottom: calc(var(--lz-space) / 2); border-bottom: var(--lz-border-w) solid var(--lz-line); font-size: 0.8125rem; font-weight: var(--lz-weight-display); letter-spacing: var(--lz-track-label); text-transform: var(--lz-case-label); }
.lzs-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: var(--lz-space); }
.lzs-tile { display: grid; gap: calc(var(--lz-space) / 3); margin: 0; font-size: 0.8125rem; }
.lzs-tile figcaption span { display: block; opacity: 0.75; font-family: monospace; font-size: 0.75rem; overflow-wrap: anywhere; }
.lzs-chip { height: 4.5rem; border: var(--lz-border-w) solid var(--lz-line); border-radius: var(--lz-radius-m); display: grid; place-items: center; font-family: var(--lz-font-display); font-size: 1.5rem; }
.lzs-type { display: grid; gap: calc(var(--lz-space) / 2); }
.lzs-type p { margin: 0; }
.lzs-display { font-family: var(--lz-font-display); font-weight: var(--lz-weight-display); letter-spacing: var(--lz-track-display); line-height: 1.1; overflow-wrap: anywhere; }
.lzs-label { font-size: 0.8125rem; letter-spacing: var(--lz-track-label); text-transform: var(--lz-case-label); }
.lzs-nums { font-variant-numeric: var(--lz-numerals); font-size: 1.25rem; }
.lzs-measure { max-width: var(--lz-measure); }
.lzs-shape { height: 4.5rem; background: var(--lz-surface-2); border: var(--lz-border-w) solid var(--lz-line); }
.lzs-depth { height: 4.5rem; background: var(--lz-paper); border: var(--lz-border-w) solid var(--lz-line); border-radius: var(--lz-radius-m); }
.lzs-row { display: flex; flex-wrap: wrap; align-items: end; gap: var(--lz-space); }
.lzs-control { display: inline-flex; align-items: center; height: var(--lz-control-h); padding-inline: calc(var(--lz-space) * 1.5); border-radius: var(--lz-radius-m); background: var(--lz-action); color: var(--lz-action-ink); }
.lzs-space { width: var(--w); height: var(--w); background: var(--lz-surface-3); }
.lzs-bars { display: grid; gap: calc(var(--lz-space) / 2); max-width: 40rem; }
.lzs-bar { display: grid; grid-template-columns: 6rem 1fr 4.5rem; align-items: center; gap: var(--lz-space); font-size: 0.8125rem; }
.lzs-track { display: block; height: 0.5rem; background: var(--lz-surface-2); border-radius: var(--lz-radius-pill); overflow: hidden; }
.lzs-bar i { display: block; height: 100%; width: var(--w); min-width: 1px; background: var(--lz-action); border-radius: var(--lz-radius-pill); }
.lzs-note { margin: 0; font-size: 0.8125rem; opacity: 0.75; }
.lzs-type-note { opacity: 1; font-weight: 600; }
.lzs-bar b { font-weight: var(--lz-weight-text); font-variant-numeric: tabular-nums; text-align: end; }
.lzs-texture-zoom { zoom: 2; }
.lzs-texture.lzs-texture-action { background-color: var(--lz-action); }
.lzs-texture { height: 8rem; border: var(--lz-border-w) solid var(--lz-line); border-radius: var(--lz-radius-l); background-color: var(--lz-surface-1); background-image: var(--lz-texture); }
.lzs-sheet { padding: calc(var(--lz-space) * 2) clamp(var(--lz-space), 4vw, calc(var(--lz-space) * 3)); }
`.trim();

const tile = (style, name, value, inner = "") =>
  `<figure class="lzs-tile"><div class="${style.cls}"${style.css ? ` style="${escape(style.css)}"` : ""}>${inner}</div><figcaption>${escape(name)}<span>${escape(value)}</span></figcaption></figure>`;
const ms = (v) => (/ms$/.test(v) ? parseFloat(v) : /s$/.test(v) ? parseFloat(v) * 1000 : 0);

// One token swatch page body for a look, with the elements of the folder in their forms after it.
export async function swatchBody(look, elements, problems) {
  const t = look.tokens;
  const colors = [
    ["paper", "--lz-paper", "background: var(--lz-paper); color: var(--lz-ink)"],
    ["ink", "--lz-ink", "background: var(--lz-ink); color: var(--lz-paper)"],
    ["action", "--lz-action", "background: var(--lz-action); color: var(--lz-action-ink)"],
    ["accent", "--lz-accent", "background: var(--lz-accent, transparent); color: var(--lz-paper)"],
    ["surface 1", "--lz-surface-1", "background: var(--lz-surface-1)"],
    ["surface 2", "--lz-surface-2", "background: var(--lz-surface-2)"],
    ["surface 3", "--lz-surface-3", "background: var(--lz-surface-3)"],
    ["line", "--lz-line", "background: var(--lz-paper); border-color: var(--lz-line); border-width: calc(var(--lz-border-w) * 4)"],
  ];
  const steps = [4, 3, 2, 1].map((n) => `<p class="lzs-display" style="font-size: calc(1rem${" * var(--lz-scale)".repeat(n)})">Ride it home on Friday</p>`);
  const shapes = [["radius s", "--lz-radius-s", "border-radius: var(--lz-radius-s)"], ["radius m", "--lz-radius-m", "border-radius: var(--lz-radius-m)"], ["radius l", "--lz-radius-l", "border-radius: var(--lz-radius-l)"], ["pill", "--lz-radius-pill", "border-radius: var(--lz-radius-pill)"], ["cut", "--lz-cut", "clip-path: polygon(var(--lz-cut) 0, 100% 0, 100% calc(100% - var(--lz-cut)), calc(100% - var(--lz-cut)) 100%, 0 100%, 0 var(--lz-cut))"]];
  const depths = [["elevation 1", "--lz-elev-1", "box-shadow: var(--lz-elev-1)"], ["elevation 2", "--lz-elev-2", "box-shadow: var(--lz-elev-2)"], ["elevation 3", "--lz-elev-3", "box-shadow: var(--lz-elev-3)"], ["inset", "--lz-inset", "box-shadow: var(--lz-inset)"], ["border", "--lz-border-w", "border-width: var(--lz-border-w)"]];
  const durations = ["--lz-dur-1", "--lz-dur-2", "--lz-dur-3", "--lz-stagger"].map((k) => {
    const v = ms(t[k]);
    return `<div class="lzs-bar"><span>${k.slice(5)}</span><span class="lzs-track"><i style="--w: ${(v / 10).toFixed(1)}%"></i></span><b>${v} ms</b></div>`;
  });
  const typeNotes = look.notes.filter((n) => n.startsWith("type "));
  const other = look.notes.filter((n) => !typeNotes.includes(n));
  const parts = [
    `<header class="lzc-head" style="margin: calc(var(--lz-space) * -3) calc(clamp(var(--lz-space), 4vw, calc(var(--lz-space) * 4)) * -1) 0"><p class="lzc-kicker">Look</p><h1 class="lzc-title">${escape(look.name)}</h1><ul class="lzc-axes" aria-label="Axes">${Object.entries(look.axes).map(([a, v]) => `<li>${a} <b>${escape(v)}</b></li>`).join("")}</ul>${other.length > 0 ? `<p class="lzc-lede">${other.map(escape).join(" ")}</p>` : ""}</header>`,
    `<section class="lzs-part"><h2>Color</h2><div class="lzs-grid">${colors.map(([n, k, css]) => tile({ cls: "lzs-chip", css }, n, t[k] ?? "not set", k === "--lz-action" || k === "--lz-paper" || k === "--lz-ink" ? "Aa" : "")).join("")}</div></section>`,
    `<section class="lzs-part"><h2>Type</h2><div class="lzs-type"><p class="lzs-note">Display and text fonts come from ## Brand.</p>${typeNotes.map((n) => `<p class="lzs-note lzs-type-note">${escape(n)}</p>`).join("")}${steps.join("")}<p class="lzs-label">A label in the look's case and tracking</p><p class="lzs-measure">We true wheels, bleed brakes and rebuild hubs, and we call you with the price before we touch a bolt. This paragraph runs to the measure of the look, ${escape(t["--lz-measure"])}, so its lines stay readable.</p><p class="lzs-nums">1,184 repairs, 4.1 days, 0123456789</p><p class="lzs-label">scale ${escape(t["--lz-scale"])}, display weight ${escape(t["--lz-weight-display"])}, numerals ${escape(t["--lz-numerals"])}</p></div></section>`,
    `<section class="lzs-part"><h2>Shape</h2><div class="lzs-grid">${shapes.map(([n, k, css]) => tile({ cls: "lzs-shape", css }, n, t[k])).join("")}</div></section>`,
    `<section class="lzs-part"><h2>Depth</h2><div class="lzs-grid">${depths.map(([n, k, css]) => tile({ cls: "lzs-depth", css }, n, t[k])).join("")}</div></section>`,
    `<section class="lzs-part"><h2>Density</h2><div class="lzs-row"><span class="lzs-control">Control height ${escape(t["--lz-control-h"])}</span>${[1, 2, 3, 4].map((n) => `<span class="lzs-space" style="--w: calc(var(--lz-space) * ${n})" title="${n} spaces"></span>`).join("")}<span class="lzs-label">space ${escape(t["--lz-space"])}</span></div></section>`,
    `<section class="lzs-part"><h2>Motion, of 1000 ms</h2><div class="lzs-bars">${durations.join("")}</div><p class="lzs-label">ease out ${escape(t["--lz-ease-out"])}</p></section>`,
    `<section class="lzs-part"><h2>Texture</h2><div class="lzs-grid"><figure class="lzs-tile"><div class="lzs-texture"></div><figcaption>on surface</figcaption></figure><figure class="lzs-tile"><div class="lzs-texture lzs-texture-zoom"></div><figcaption>zoomed 2x</figcaption></figure><figure class="lzs-tile"><div class="lzs-texture lzs-texture-action"></div><figcaption>on action</figcaption></figure></div></section>`,
  ];
  if (elements.length > 0) {
    const blocks = [];
    for (const e of elements) blocks.push(await blockHtml(e, await catalogCopy(e), problems));
    parts.push(`<section class="lzs-part"><h2>Elements</h2><div class="lzc-items">${blocks.join("\n")}</div></section>`);
  }
  return `<main class="lzs">\n${parts.join("\n")}\n</main>`;
}

// The seed the recipe sheet asks suggest-look for. Any fixed number would do; this one is printed on the sheet, so
// lazuli suggest-look --seed <it> --recipe <id> in a new project with the same Brand shows the same three looks.
export const RECIPE_SEED = 1;

// The three looks suggest-look --recipe <id> proposes on the synthetic Brand to a person with no history:
// { seed, looks: [{ name, preset, axes }] }, name being the preset or "own-<n>" for a look of its own.
export async function recipeLooks(id, { componentsDir } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "lazuli-recipe-sheet-"));
  try {
    const cwd = join(dir, "project");
    const home = join(dir, "home");
    await mkdir(cwd);
    await mkdir(home);
    await writeFile(join(cwd, "LAZULI.md"), (await lazuliMdFor("Classic")).replace(/\n## Look\n[\s\S]*$/, "\n"));
    const r = await suggestLook({ cwd, home, seed: RECIPE_SEED, recipe: id, componentsDir });
    if (r.compared !== 0) throw new Error("The history of the recipe sheet is not empty.");
    return { seed: r.seed, looks: r.proposals.map((p, i) => ({ name: p.preset ?? `own-${i + 1}`, preset: p.preset ?? null, axes: p.axes })) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// The recipe pages: one per recipe and look, under <out>/pages/<look>/recipe-<id>.html.
async function writeRecipePages({ out, componentsDir }) {
  const { pieces } = await loadItems(componentsDir);
  const { recipes, problems } = await loadRecipes({ ...(componentsDir ? { dir: join(componentsDir, "recipes") } : {}) });
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const pages = [];
  let seed = null;
  for (const { id } of recipes) {
    const { recipe, copy } = await findRecipe(id, componentsDir);
    const proposed = await recipeLooks(id, { componentsDir });
    seed = proposed.seed;
    for (const [i, l] of proposed.looks.entries()) {
      const look = await axesLook(l);
      const lookLabel = l.preset ? `the ${l.preset} look` : `a look of its own (${axisValues(l.axes)})`;
      const { html } = await recipePage({ recipe, copy, pieces, look: look.look, axes: look.axes, lookLabel, styles: [fontCss("../../")] });
      const dir = join(out, "pages", l.name);
      await mkdir(dir, { recursive: true });
      const file = join(dir, `recipe-${id}.html`);
      await writeFile(file, html);
      pages.push({ key: `recipe-${id}`, title: `${recipe.name} (${id}), look ${i + 1} of 3`, look: l.name, file });
    }
  }
  return { pages, seed };
}

// The pages of the sheet: { key, title, look, file }. Pages go to <out>/pages/<look>/, so the fonts are two up.
async function writePages({ lot, out, items }) {
  const pages = [];
  const problems = [];
  const write = async (key, title, look, html) => {
    const dir = join(out, "pages", look.name);
    await mkdir(dir, { recursive: true });
    const file = join(dir, `${key}.html`);
    await writeFile(file, html);
    pages.push({ key, title, look: look.name, file });
  };
  const attrs = (look) => (look.axes.motion === "still" ? { "data-lz-motion": "still" } : {});
  if (lot === "A") {
    for (const name of Object.keys(kitLook().presets)) {
      const look = await presetLook(name);
      const body = await swatchBody(look, items.elements, problems);
      const styles = [fontCss("../../"), look.css, CATALOG_CSS, SHEET_CSS, ...withDeps(items.elements).map((e) => itemCss(e, { deps: false }))];
      await write("look", "Look tokens", look, pageHtml({ title: `${name} look`, attrs: attrs(look), styles, body, scripts: await itemScripts(items.elements) }));
    }
  } else {
    for (const [list, looks] of [[items.elements, ELEMENT_LOOKS], [items.pieces, SECTION_LOOKS]]) {
      for (const item of list) {
        const key = `${item.kind === "element" ? "element" : "section"}-${item.id}`;
        for (const name of looks) {
          const look = await presetLook(name);
          const block = await blockHtml(item, await catalogCopy(item), problems);
          const styles = [fontCss("../../"), look.css, CATALOG_CSS, SHEET_CSS, itemCss(item)];
          const scripts = await itemScripts(itemElements(item));
          await write(key, item.name, look, pageHtml({ title: `${item.name}, ${name}`, attrs: attrs(look), styles, body: `<main class="lzs-sheet">\n${block}\n</main>`, scripts }));
        }
      }
    }
  }
  if (problems.length > 0) throw new Error([...new Set(problems)].join("\n"));
  return pages;
}

// Screenshots every page at each width, light and dark, at rest (reduced motion): <out>/<key>/<look>-<width>-<scheme>.png.
async function shoot({ out, pages, runtime }) {
  const browser = await openBrowser();
  const shots = [];
  try {
    for (const width of WIDTHS) {
      for (const scheme of SCHEMES) {
        const context = await browser.newContext({ viewport: { width, height: HEIGHTS[width] }, colorScheme: scheme, reducedMotion: "reduce" });
        try {
          const page = await context.newPage();
          for (const p of pages) {
            await page.goto(pathToFileURL(p.file).href, { waitUntil: "load" });
            await page.evaluate((s) => document.documentElement.setAttribute("data-theme", s), scheme);
            await page.evaluate(() => document.fonts.ready);
            // A full-page shot does not scroll, so a picture marked loading="lazy" below the first view would stay
            // empty: every picture is loaded before the shot.
            await page.evaluate(() => Promise.all([...document.images].map((img) => {
              img.loading = "eager";
              return img.decode().catch(() => {});
            })));
            const png = join(out, p.key, `${p.look}-${width}-${scheme}.png`);
            await mkdir(join(out, p.key), { recursive: true });
            await page.screenshot({ path: png, fullPage: true });
            shots.push({ ...p, width, scheme, png });
          }
          // The motion runtime page carries its own tokens: it is shown once per width, at rest, light.
          if (runtime && scheme === "light") {
            await page.goto(pathToFileURL(RUNTIME_PAGE).href, { waitUntil: "load" });
            const png = join(out, "runtime", `at-rest-${width}-light.png`);
            await mkdir(join(out, "runtime"), { recursive: true });
            await page.screenshot({ path: png });
            shots.push({ key: "runtime", title: "Motion runtime page, first view at rest", look: "at-rest", width, scheme, png });
          }
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
  return shots;
}

// The index of the sheet: one row per item and look, the four frames side by side.
function indexHtml({ lot, out, shots, lede = "" }) {
  const rows = new Map();
  for (const s of shots) {
    const k = `${s.key}|${s.look}`;
    if (!rows.has(k)) rows.set(k, { title: s.title, look: s.look, key: s.key, cells: [] });
    rows.get(k).cells.push(s);
  }
  const cell = (s) => {
    const href = relative(out, s.png).split("\\").join("/");
    return `<figure><a href="${escape(href)}"><img src="${escape(href)}" alt="${escape(`${s.title}, ${s.look}, ${s.width} px, ${s.scheme}`)}" loading="lazy"></a><figcaption>${s.width} px, ${s.scheme}</figcaption></figure>`;
  };
  const body = [...rows.values()].map((r) => `<section><h2>${escape(r.title)} <small>${escape(r.look)}</small></h2><div class="row">${r.cells.map(cell).join("")}</div></section>`).join("\n");
  const css = `
body { margin: 0; padding: 24px; font: 14px/1.45 system-ui, sans-serif; background: #f4f4f2; color: #1b1b1b; }
h1 { margin: 0 0 4px; font-size: 22px; } p { margin: 0 0 24px; color: #555; }
section { margin-bottom: 32px; } h2 { margin: 0 0 8px; font-size: 15px; } small { font-weight: 400; color: #666; }
.row { display: grid; grid-template-columns: 2fr 2fr 1fr 1fr; gap: 12px; align-items: start; }
figure { margin: 0; } img { display: block; width: 100%; height: auto; max-height: 720px; object-fit: cover; object-position: top; border: 1px solid #d4d4d0; background: #fff; }
figcaption { margin-top: 4px; color: #666; font-size: 12px; }
@media (max-width: 700px) { .row { grid-template-columns: 1fr 1fr; } }`;
  return pageHtml({ title: `Lot ${lot} contact sheet`, styles: [css], body: `<h1>Lot ${escape(lot)} contact sheet</h1>\n<p>${lede ? `${escape(lede)} ` : ""}${shots.length} frames. Open a frame for its full size.</p>\n${body}` });
}

export async function contactSheet({ lot, out, componentsDir }) {
  if (lot === "I") {
    out = resolve(out);
    await rm(join(out, "pages"), { recursive: true, force: true });
    await copyFonts(out);
    const { pages, seed } = await writeRecipePages({ out, componentsDir });
    const shots = await shoot({ out, pages, runtime: false });
    const index = join(out, "index.html");
    const lede = `Each recipe as a sample page, every section in its default layout, in the three looks lazuli suggest-look --recipe <id> --seed ${seed} proposes on an empty history. Seed ${seed}. Each recipe tells of one business of its own, in its words and its pictures.`;
    await writeFile(index, indexHtml({ lot, out, shots, lede }));
    return { index, shots };
  }
  const kit = await loadItems(componentsDir);
  const items = lot === "A" ? kit : lotItems(lot, kit);
  if (items === null || items.elements.length + items.pieces.length === 0) {
    if (lot !== "A") throw new Error(`Lot ${lot} adds no element or section to this components folder, so there is no sheet.`);
  }
  out = resolve(out);
  await rm(join(out, "pages"), { recursive: true, force: true });
  await copyFonts(out);
  const pages = await writePages({ lot, out, items });
  const shots = await shoot({ out, pages, runtime: lot === "A" });
  const index = join(out, "index.html");
  await writeFile(index, indexHtml({ lot, out, shots }));
  return { index, shots };
}

async function main() {
  const args = process.argv.slice(2);
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const lot = value("--lot")?.toUpperCase();
  const out = value("--out");
  const componentsDir = value("--components") ? resolve(value("--components")) : undefined;
  const known = new Set(["--lot", "--out", "--components"]);
  const bad = args.filter((a, i) => a.startsWith("--") && !known.has(a) && !known.has(args[i - 1]));
  if (!(LOTS.includes(lot) || lot === "I") || !out || bad.length > 0) {
    console.error("Usage: node scripts/contact-sheet.mjs --lot <A-I> --out <dir> [--components <dir>]");
    process.exit(2);
  }
  try {
    const { index, shots } = await contactSheet({ lot, out, componentsDir });
    console.log(`Wrote ${shots.length} frames and ${index}.`);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
