// lazuli show-catalog: one local page with every element and section of the catalog, in the project's look (the
// Brand lines and ## Look of LAZULI.md), to choose from. Slots hold the copy of each catalog.yaml, written with
// the element or section, never placeholder text. The page carries everything it uses (tokens, CSS, images,
// the classic motion runtime and the element scripts), so it opens from disk with no network request.
// The page parts are exported for the scripts that render the catalog in other looks.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { FAMILIES, withDeps } from "../components/load.mjs";
import { readLazuliMd } from "../project/lazuli-md.mjs";
import { AXES, kitLook } from "../look/load.mjs";
import { axisValues, lookName, projectLooks } from "../look/choose.mjs";
import { lazuliHome } from "../variety/history.mjs";
import { resolveLook } from "../look/resolve.mjs";
import { AddInputError, holds11, readKit, resolveTheme, tokensCss, withForm } from "./add.mjs";

const RUNTIME_CLASSIC = new URL("../../components/runtime/lazuli-motion.classic.js", import.meta.url);
const IMAGE_TYPES = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif" };

export const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const stripLead = (html) => html.trim().replace(/^(?:<!--[\s\S]*?-->\s*)+/, "");
const isElement = (item) => item.kind === "element";
const label = (item) => `${isElement(item) ? "Element" : "Section"} ${item.id}`;
export const familyTitle = (family) => (family === "ai" ? "AI" : family[0].toUpperCase() + family.slice(1).replace(/-/g, " "));

// The copy of catalog.yaml beside the element or section ({} when there is none, so each slot is named).
export async function catalogCopy(item) {
  let text;
  try {
    text = await readFile(path.join(item.dir, "catalog.yaml"), "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") return {};
    throw err;
  }
  try {
    const copy = YAML.parse(text);
    return copy !== null && typeof copy === "object" && !Array.isArray(copy) ? copy : {};
  } catch (err) {
    throw new AddInputError([`${label(item)}: catalog.yaml is not valid YAML (${err.message}).`]);
  }
}

// The markup with every {{slot}} filled from the copy. A slot that ends in -src names an image beside catalog.yaml,
// which the page carries as a data URL. Problems are collected, not thrown.
export async function fillSlots(markup, copy, item, problems) {
  const slots = [...new Set([...markup.matchAll(/\{\{([a-z0-9-]+)\}\}/gi)].map((m) => m[1]))];
  const values = {};
  for (const slot of slots) {
    const text = copy[slot];
    if (typeof text !== "string" && typeof text !== "number") {
      problems.push(`${label(item)}: catalog.yaml has no text for the slot ${slot}.`);
      continue;
    }
    if (!slot.endsWith("-src")) {
      values[slot] = escape(text);
      continue;
    }
    const file = path.resolve(item.dir, String(text));
    const type = IMAGE_TYPES[path.extname(file).toLowerCase()];
    if (!file.startsWith(path.resolve(item.dir) + path.sep) || type === undefined) {
      problems.push(`${label(item)}: catalog.yaml names ${text} for the slot ${slot}, which is not an image beside it.`);
      continue;
    }
    try {
      values[slot] = `data:${type};base64,${(await readFile(file)).toString("base64")}`;
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
      problems.push(`${label(item)}: catalog.yaml names ${text} for the slot ${slot}, and there is no such file.`);
    }
  }
  return markup.replace(/\{\{([a-z0-9-]+)\}\}/gi, (whole, slot) => values[slot] ?? whole);
}

// The element's markup in one form: the form's own markup, or the default markup with data-form set.
export function formMarkup(element, formId) {
  const form = element.forms.find((f) => f.id === formId);
  return form.html ? stripLead(form.html) : withForm(stripLead(element.html), form.id);
}

// The layouts of a section: the default markup until the section lists its own.
export const layoutsOf = (piece) => (piece.layouts ?? [{ id: "default" }]).map((l) => ({ id: l.id, html: stripLead(l.html ?? piece.html), css: l.css ?? null }));

// The elements an item is made of: an element itself; a section, the elements its layouts name, each with the
// elements it uses placed before it.
export const itemElements = (item) => (isElement(item) ? [item] : withDeps((item.layouts ?? []).flatMap((l) => l.uses ?? [])));

// The CSS an item brings: the CSS of the elements an element uses, or of the elements a section's layouts are made
// of (left out with deps false, for a page that holds them already), its own, and the CSS of each layout of a section.
export const itemCss = (item, { deps = true } = {}) =>
  [...(deps ? (isElement(item) ? item.deps ?? [] : itemElements(item)).map((d) => d.css) : []), item.css, ...(isElement(item) ? [] : layoutsOf(item).map((l) => l.css))]
    .filter(Boolean)
    .map((c) => c.trimEnd())
    .join("\n\n");

const command = (item, flag, id, first) => `lazuli add ${item.id}${id === first ? "" : ` ${flag} ${id}`}`;

// One block of the catalog: the name, what it is, and the item in each form or layout with the command that adds it.
export async function blockHtml(item, copy, problems) {
  const id = `${isElement(item) ? "element" : "section"}-${item.id}`;
  const specimens = [];
  if (isElement(item)) {
    const first = item.forms[0].id;
    for (const form of item.forms) {
      const markup = await fillSlots(formMarkup(item, form.id), copy, item, problems);
      specimens.push(
        `<figure class="lzc-specimen">\n<div class="lzc-stage">\n${markup}\n</div>\n` +
          `<figcaption><span class="lzc-specimen__name">${escape(form.id)}${form.id === first ? " (default)" : ""}</span> <code>${escape(command(item, "--form", form.id, first))}</code></figcaption>\n</figure>`,
      );
    }
  } else {
    const layouts = layoutsOf(item);
    for (const layout of layouts) {
      const markup = await fillSlots(layout.html, copy, item, problems);
      specimens.push(
        `<figure class="lzc-specimen lzc-specimen--band">\n<figcaption><span class="lzc-specimen__name">${escape(layout.id)}${layout.id === layouts[0].id && layout.id !== "default" ? " (default)" : ""}</span> <code>${escape(command(item, "--layout", layout.id, layouts[0].id))}</code></figcaption>\n` +
          `<div class="lzc-band">\n${markup}\n</div>\n</figure>`,
      );
    }
  }
  const facts = isElement(item)
    ? [`${item.forms.length} ${item.forms.length === 1 ? "form" : "forms"}`, item.sizes.length > 0 ? `sizes ${item.sizes.join(", ")}` : null, item.motion ? "moves, and keeps still under reduced motion" : null]
    : [item.effect];
  const variants = item.variants.length > 0 ? `<p class="lzc-item__variants">Break variants: ${item.variants.map((v) => `<code>${escape(v.id)}</code> (breaks ${escape(v.breaks)})`).join(", ")}</p>\n` : "";
  return [
    `<article class="lzc-item${isElement(item) ? "" : " lzc-item--section"}" id="${id}" aria-labelledby="${id}-name">`,
    `<header class="lzc-item__head">\n<h3 class="lzc-item__name" id="${id}-name">${escape(item.name)}</h3>`,
    `<p class="lzc-item__facts">${facts.filter(Boolean).map((f) => escape(f.trim().replace(/[.!?]$/, ""))).join(". ")}.</p>\n${variants}</header>`,
    `<div class="lzc-specimens">\n${specimens.join("\n")}\n</div>`,
    "</article>",
  ].join("\n");
}

// The page around the catalog: every rule reads the look tokens, so the frame wears the project's look too.
export const CATALOG_CSS = `
html { background: var(--lz-paper); color: var(--lz-ink); }
body { margin: 0; font-family: var(--lz-font-text); font-weight: var(--lz-weight-text); line-height: 1.5; }
.lzc-head, .lzc-group { padding-inline: clamp(var(--lz-space), 5vw, calc(var(--lz-space) * 4)); }
.lzc-head { padding-block: calc(var(--lz-space) * 4) calc(var(--lz-space) * 3); border-bottom: var(--lz-border-w) solid var(--lz-line); background-color: var(--lz-surface-1); background-image: var(--lz-texture); }
.lzc-kicker, .lzc-group__count, .lzc-specimen__name { font-size: 0.8125rem; letter-spacing: var(--lz-track-label); text-transform: var(--lz-case-label); }
.lzc-kicker { margin: 0 0 var(--lz-space); }
.lzc-title { margin: 0; max-width: 24ch; font-family: var(--lz-font-display); font-weight: var(--lz-weight-display); letter-spacing: var(--lz-track-display); font-size: clamp(2rem, calc(1rem * var(--lz-scale) * var(--lz-scale) * var(--lz-scale) * var(--lz-scale)), 4rem); line-height: 1.08; }
.lzc-lede { margin: calc(var(--lz-space) * 1.5) 0 0; max-width: var(--lz-measure); }
.lzc-axes { display: flex; flex-wrap: wrap; gap: calc(var(--lz-space) / 2); margin: calc(var(--lz-space) * 2) 0 0; padding: 0; list-style: none; }
.lzc-axes li { padding: calc(var(--lz-space) / 4) calc(var(--lz-space) * 0.75); border: var(--lz-border-w) solid var(--lz-line); border-radius: var(--lz-radius-pill); background: var(--lz-paper); font-size: 0.875rem; font-variant-numeric: var(--lz-numerals); }
.lzc-axes b { font-weight: var(--lz-weight-display); }
.lzc-nav { margin-top: calc(var(--lz-space) * 2); }
.lzc-nav ul { display: flex; flex-wrap: wrap; gap: calc(var(--lz-space) / 2) calc(var(--lz-space) * 1.5); margin: 0; padding: 0; list-style: none; }
.lzc-nav a { color: var(--lz-ink); text-underline-offset: 0.2em; text-decoration-color: var(--lz-line); }
.lzc-nav a:hover { text-decoration-color: currentColor; }
a:focus-visible { outline: calc(var(--lz-border-w) * 2) solid var(--lz-action); outline-offset: calc(var(--lz-border-w) * 2); border-radius: var(--lz-radius-s); }
.lzc-group { padding-block: calc(var(--lz-space) * 4) calc(var(--lz-space) * 2); }
.lzc-group + .lzc-group { border-top: var(--lz-border-w) solid var(--lz-line); }
.lzc-group__head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--lz-space); margin-bottom: calc(var(--lz-space) * 2); }
.lzc-group__title { margin: 0; font-family: var(--lz-font-display); font-weight: var(--lz-weight-display); letter-spacing: var(--lz-track-display); font-size: calc(1rem * var(--lz-scale) * var(--lz-scale)); line-height: 1.2; }
.lzc-group__count { margin: 0; }
.lzc-items { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr)); gap: calc(var(--lz-space) * 2); }
.lzc-item { display: grid; align-content: start; gap: var(--lz-space); min-width: 0; }
.lzc-item--section { grid-column: 1 / -1; }
.lzc-item__head { display: grid; gap: calc(var(--lz-space) / 4); }
.lzc-item__name { margin: 0; font-family: var(--lz-font-display); font-weight: var(--lz-weight-display); font-size: calc(1rem * var(--lz-scale)); line-height: 1.25; }
.lzc-item__facts, .lzc-item__variants { margin: 0; max-width: var(--lz-measure); font-size: 0.875rem; }
.lzc-specimens { display: grid; gap: var(--lz-space); }
.lzc-specimen { display: grid; gap: calc(var(--lz-space) / 2); margin: 0; min-width: 0; }
.lzc-stage { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--lz-space); min-height: calc(var(--lz-control-h) * 3); padding: calc(var(--lz-space) * 2); border: var(--lz-border-w) solid var(--lz-line); border-radius: var(--lz-radius-l); background: var(--lz-paper); }
.lzc-band { border-block: var(--lz-border-w) solid var(--lz-line); }
.lzc-specimen figcaption { display: flex; flex-wrap: wrap; align-items: baseline; gap: calc(var(--lz-space) / 2) var(--lz-space); font-size: 0.875rem; }
.lzc-specimen code, .lzc-item__variants code { padding: 0 calc(var(--lz-space) / 3); border-radius: var(--lz-radius-s); background: var(--lz-surface-2); font-family: monospace; font-size: 0.8125rem; }
`.trim();

// One HTML page: the head, the styles in order, the body and the scripts at its end (inline, so it works from disk).
export function pageHtml({ title, lang = "en", attrs = {}, styles = [], body, scripts = [] }) {
  const attr = Object.entries(attrs).map(([k, v]) => ` ${k}="${escape(v)}"`).join("");
  return [
    "<!doctype html>",
    `<html lang="${lang}"${attr}>`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escape(title)}</title>`,
    ...styles.filter(Boolean).map((css) => `<style>\n${css.trimEnd()}\n</style>`),
    "</head>",
    "<body>",
    body,
    ...scripts.filter(Boolean).map((js) => `<script>\n${js.trimEnd().replace(/<\/script/gi, "<\\/script")}\n</script>`),
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

// The classic runtime and the scripts of the elements that need them, in that order, each used element's script
// before the script of the element that uses it.
export async function itemScripts(elements) {
  const all = withDeps(elements);
  const moving = all.filter((e) => e.script || e.motion);
  if (moving.length === 0) return [];
  return [await readFile(RUNTIME_CLASSIC, "utf8"), ...all.filter((e) => e.script && e.js).map((e) => e.js)];
}

// The look of the project: ## Look, or with none the look add would take (Classic for a 1.1 project, else the
// chosen one), said in a note. LAZULI.md is never written.
async function projectLook(md, theme, cwd, data, home) {
  if (md.look.axes) return { lookIn: md.look, note: null };
  const after = "LAZULI.md is unchanged; lazuli add --look <preset> sets one.";
  if (await holds11(md, cwd)) {
    return {
      lookIn: { axes: data.presets.Classic, preset: "Classic", history: md.look.history },
      note: `No ## Look in LAZULI.md and this project holds Lazuli 1.1 pieces, so the catalog shows the Classic look. ${after}`,
    };
  }
  // The look add would choose: the first that suggest-look proposes.
  const { proposals, notes } = await projectLooks({ cwd, home, brand: md.brand, theme, data });
  const chosen = proposals[0];
  return {
    lookIn: { axes: chosen.axes, preset: chosen.preset, history: md.look.history },
    notes,
    note: `No ## Look in LAZULI.md, so the catalog shows ${lookName(chosen)} (${axisValues(chosen.axes)}). ${after}`,
  };
}

export async function showCatalog({ cwd = process.cwd(), out = path.join(".lazuli", "catalog"), componentsDir, home = lazuliHome() } = {}) {
  const { pieces, elements, problems: kitProblems } = await readKit(componentsDir);
  const md = await readLazuliMd(cwd);
  if (!md) throw new AddInputError(["No LAZULI.md here. Run lazuli start-project first, then write the Brand colors and fonts in it."]);
  const problems = [];
  const theme = resolveTheme(md.brand, undefined, problems);
  if (!theme) throw new AddInputError(problems);
  const data = kitLook();
  const { lookIn, note, notes: read = [] } = await projectLook(md, theme, cwd, data, home);
  const look = resolveLook(lookIn, { brand: md.brand, theme, problems: md.problems });
  const axes = Object.fromEntries(AXES.map((a) => [a, lookIn.axes[a] ?? data.presets.Classic[a]]));

  const byFamily = [...elements].sort((a, b) => FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) || a.id.localeCompare(b.id));
  const groups = [];
  for (const family of FAMILIES) {
    const members = byFamily.filter((e) => e.family === family);
    if (members.length > 0) groups.push({ id: `family-${family}`, title: familyTitle(family), items: members });
  }
  if (pieces.length > 0) groups.push({ id: "sections", title: "Sections", items: pieces });

  const fill = [];
  const rendered = [];
  for (const group of groups) {
    const blocks = [];
    for (const item of group.items) blocks.push(await blockHtml(item, await catalogCopy(item), fill));
    const noun = group.id === "sections" ? "section" : "element";
    const count = `${group.items.length} ${noun}${group.items.length === 1 ? "" : "s"}`;
    rendered.push(
      `<section class="lzc-group" id="${group.id}" aria-labelledby="${group.id}-title">\n<div class="lzc-group__head">\n<h2 class="lzc-group__title" id="${group.id}-title">${escape(group.title)}</h2>\n<p class="lzc-group__count">${count}</p>\n</div>\n<div class="lzc-items">\n${blocks.join("\n")}\n</div>\n</section>`,
    );
  }
  if (fill.length > 0) throw new AddInputError([...new Set(fill)]);

  const lookName = lookIn.preset ? `the ${lookIn.preset} look` : "this project's own look";
  const header = [
    '<header class="lzc-head">',
    '<p class="lzc-kicker">Lazuli catalog</p>',
    `<h1 class="lzc-title">Every element and section, in ${escape(lookName)}</h1>`,
    `<p class="lzc-lede">The colors and fonts come from ## Brand and the look from ## Look in LAZULI.md. Under each one is the command that adds it to the project.</p>`,
    kitProblems.length > 0 ? `<p class="lzc-lede">Some elements or sections were left out because they could not be read (${kitProblems.length}). The command prints each one.</p>` : "",
    `<ul class="lzc-axes" aria-label="Look">${AXES.map((a) => `<li>${a} <b>${escape(axes[a])}</b></li>`).join("")}</ul>`,
    groups.length > 0 ? `<nav class="lzc-nav" aria-label="Families"><ul>${groups.map((g) => `<li><a href="#${g.id}">${escape(g.title)}</a></li>`).join("")}</ul></nav>` : "",
    "</header>",
  ].join("\n");
  const body = `${header}\n<main>\n${rendered.length > 0 ? rendered.join("\n") : '<p class="lzc-group">The catalog holds no element or section.</p>'}\n</main>`;
  const html = pageHtml({
    title: `Lazuli catalog, ${lookIn.preset ?? "own look"}`,
    attrs: axes.motion === "still" ? { "data-lz-motion": "still" } : {},
    styles: [tokensCss(look), CATALOG_CSS, ...groups.flatMap((g) => g.items.map((item) => itemCss(item, { deps: false })))],
    body,
    scripts: [...(await itemScripts(elements)), ...pieces.filter((p) => p.script).map((p) => p.js)],
  });

  const dir = path.resolve(cwd, out);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "index.html");
  await writeFile(file, html);
  const notes = md.problems.filter((p) => p.startsWith("Brand:") || p.startsWith("Look:"));
  notes.push(...kitProblems.map((p) => `Left out of the catalog: ${p}`));
  notes.push(...read);
  if (note) notes.push(note);
  notes.push(...look.notes);
  return { file, count: elements.length + pieces.length, notes, look: { axes, preset: lookIn.preset ?? null } };
}
