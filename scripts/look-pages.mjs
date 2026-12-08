// What contact-sheet.mjs and visual-check.mjs share: the synthetic Brand they render with (the element fixture
// project, a bicycle repair shop, with its two test-only fonts), a look resolved from a preset, the lots and the
// elements and sections each one adds, and the page that holds one element or section alone.
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FAMILIES } from "../src/components/load.mjs";
import { SECTIONS_1_1, readKit, resolveTheme, tokensCss } from "../src/commands/add.mjs";
import { AXES, kitLook } from "../src/look/load.mjs";
import { resolveLook } from "../src/look/resolve.mjs";
import { readLazuliMd } from "../src/project/lazuli-md.mjs";
import { catalogCopy, escape, fillSlots, formMarkup, itemCss, layoutsOf, pageHtml } from "../src/commands/show-catalog.mjs";

export const BRAND_DIR = fileURLToPath(new URL("../tests/fixtures/elements/", import.meta.url));
const FONT_DIR = fileURLToPath(new URL("../tests/fixtures/components/fonts/", import.meta.url));
const FONT_FILES = ["lora-latin-400-normal.woff2", "geist-latin.woff2", "Lora-OFL.txt", "Geist-OFL.txt"];

// The looks each kind is shown in: three contrasting presets for elements, three for sections.
export const ELEMENT_LOOKS = ["Swiss", "Studio", "Circuit"];
export const SECTION_LOOKS = ["Atelier", "Brut", "Kinetic"];
export const SCHEMES = ["light", "dark"];

// The lots of the catalog and what each one adds: A the look and the runtime (no element or section), B the rule
// against sameness (nothing to render), C to E the elements by family, F the six sections of 1.1, G the new
// sections, H all of them.
const LOT_FAMILIES = {
  C: ["actions", "inputs", "selection", "feedback"],
  D: ["display", "overlays", "navigation", "data", "media"],
  E: ["kinetic-text", "surfaces", "ai"],
};
export const LOTS = ["A", "B", "C", "D", "E", "F", "G", "H"];

// The elements and sections a lot adds, null for a lot that adds none (A and B). No lot: every one.
export function lotItems(lot, { elements, pieces }) {
  if (lot === undefined || lot === "H") return { elements, pieces };
  if (lot === "A" || lot === "B") return null;
  if (LOT_FAMILIES[lot]) return { elements: elements.filter((e) => LOT_FAMILIES[lot].includes(e.family)), pieces: [] };
  if (lot === "F") return { elements: [], pieces: pieces.filter((p) => SECTIONS_1_1.includes(p.id)) };
  return { elements: [], pieces: pieces.filter((p) => !SECTIONS_1_1.includes(p.id)) };
}

// The elements (by family) and sections of a components folder; a problem in it stops the script.
export async function loadItems(componentsDir) {
  const { elements, pieces, problems } = await readKit(componentsDir);
  if (problems.length > 0) throw new Error(`The components folder has problems:\n${problems.join("\n")}`);
  const byFamily = [...elements].sort((a, b) => FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) || a.id.localeCompare(b.id));
  return { elements: byFamily, pieces };
}

// Keeps the ids --only names; an id that is no element or section stops the script.
export function onlyItems(items, only) {
  if (!only) return items;
  const ids = only.split(",").map((s) => s.trim()).filter(Boolean);
  const known = new Set([...items.elements, ...items.pieces].map((i) => i.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length > 0) throw new Error(`--only names ${unknown.join(", ")}, which this selection does not hold.`);
  return { elements: items.elements.filter((e) => ids.includes(e.id)), pieces: items.pieces.filter((p) => ids.includes(p.id)) };
}

let brand = null;
async function readBrand() {
  if (brand) return brand;
  const md = await readLazuliMd(BRAND_DIR);
  const problems = [];
  const theme = resolveTheme(md.brand, undefined, problems);
  if (!theme) throw new Error(problems.join("\n"));
  brand = { md, theme };
  return brand;
}

// A preset (or Classic) resolved on the synthetic Brand: { name, axes, tokens (the resolved set), css, notes }.
export async function presetLook(name) {
  const data = kitLook();
  if (!data.presets[name]) throw new Error(`No preset ${name}.`);
  return axesLook({ name, axes: data.presets[name], preset: name });
}

// Any look (a preset, or axes of its own with preset null) resolved on the synthetic Brand, named name.
export async function axesLook({ name, axes, preset = null }) {
  const { md, theme } = await readBrand();
  const look = resolveLook({ axes, ...(preset ? { preset } : {}) }, { brand: md.brand, theme, problems: [] });
  return { name, axes: Object.fromEntries(AXES.map((a) => [a, axes[a]])), tokens: look.tokens, dark: look.dark, light: look.light ?? null, css: tokensCss(look), notes: look.notes, look };
}

// The LAZULI.md of a folder of pages in one look: the synthetic Brand and that preset under ## Look.
export async function lazuliMdFor(name) {
  const text = await readFile(join(BRAND_DIR, "LAZULI.md"), "utf8");
  return text.replace(/\n## Look\n[\s\S]*$/, `\n## Look\n\n- preset: ${name}\n`);
}

// The two fonts the Brand names, copied once into <out>/fonts; the CSS that reads them from a page in a folder
// below <out> (rel is the way up, such as "../").
export async function copyFonts(out) {
  await mkdir(join(out, "fonts"), { recursive: true });
  for (const f of FONT_FILES) await copyFile(join(FONT_DIR, f), join(out, "fonts", f));
}
export const fontCss = (rel) =>
  [
    `@font-face { font-family: "Lora"; src: url("${rel}fonts/lora-latin-400-normal.woff2") format("woff2"); font-weight: 400; font-style: normal; font-display: block; }`,
    `@font-face { font-family: "Geist"; src: url("${rel}fonts/geist-latin.woff2") format("woff2"); font-weight: 100 900; font-style: normal; font-display: block; }`,
  ].join("\n");

// Off screen but read by assistive technology and the heading outline, as on the element fixture pages.
const BARE_CSS = [
  "html { background: var(--lz-paper); }",
  "body { margin: 0; font-family: var(--lz-font-text); color: var(--lz-ink); }",
  ".fixture-title { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }",
  ".fixture-family { display: grid; gap: calc(var(--lz-space) * 3); justify-items: start; padding: calc(var(--lz-space) * 4); }",
].join("\n");

// The page that holds one element in one form, or one section in one layout, alone (as check-design reads it):
// the tokens of the look, the item's CSS, and for an element that moves the classic runtime and its script; a section's
// own script comes after the scripts given, on a layout that uses it.
export async function barePage({ item, form, layout, look, theme, rel, scripts }) {
  const problems = [];
  const copy = await catalogCopy(item);
  const isElement = item.kind === "element";
  const markup = isElement ? formMarkup(item, form) : layoutsOf(item).find((l) => l.id === layout).html;
  const filled = await fillSlots(markup, copy, item, problems);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const title = `${item.name}, ${isElement ? form : layout}, ${look.name}, ${theme}`;
  const needsTitle = !/<h1[\s>]/i.test(filled);
  const body = isElement
    ? `<main class="fixture-family">\n<h1 class="fixture-title">${escape(item.name)}</h1>\n${filled}\n</main>`
    : `<main>\n${needsTitle ? `<h1 class="fixture-title">${escape(item.name)}</h1>\n` : ""}${filled}\n</main>`;
  const attrs = { "data-theme": theme, ...(look.axes.motion === "still" ? { "data-lz-motion": "still" } : {}) };
  const own = !isElement && item.layouts?.find((l) => l.id === layout)?.script ? [item.js] : [];
  return pageHtml({ title, attrs, styles: [fontCss(rel), look.css, BARE_CSS, itemCss(item)], body, scripts: [...(scripts ?? []), ...own] });
}
