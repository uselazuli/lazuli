import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import vm from "node:vm";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { FAMILIES, KIT_COMPONENTS_DIR, loadElements, loadPieces, withDeps } from "../components/load.mjs";
import { loadRecipes } from "../components/recipes.mjs";
import { brandFont, parseLazuliMd, readLazuliMd } from "../project/lazuli-md.mjs";
import { AddInputError } from "./add-error.mjs";
import { AXES, kitLook } from "../look/load.mjs";
import { axisValues, lookArg, lookName, projectLooks } from "../look/choose.mjs";
import { lazuliHome } from "../variety/history.mjs";
import { changeLook, lookLines, writeLook } from "../project/log.mjs";
import { contrastPairs, groundColors, mixedFromColors, pieceGround, resolveLook } from "../look/resolve.mjs";

const VERSION = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;
// WCAG 2 luminance and contrast ratio, the same library the page measurers use.
const contrastLib = vm.runInThisContext(readFileSync(new URL("../measure/in-page/contrast.js", import.meta.url), "utf8"));

export { AddInputError };

const ROLES = ["ink", "paper", "action", "accent"];
const REQUIRED = ["ink", "paper", "action"];
// The hex shown in "a line such as" for a missing role; an example of the line's form, never written as a value.
const EXAMPLE = { ink: "#1A1A1A", paper: "#FAF7F0", action: "#23399A", "ink dark": "#ECEBE6", "paper dark": "#111318", "action dark": "#8FA3F0" };
const norm = (s) => String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();

const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const ratioOf = (a, b) => contrastLib.ratio(rgb(a), rgb(b));

// --map as given on the command line (role=name,...) or as an object, read into { role: name }.
function readMap(map, problems) {
  if (map === undefined || map === null || map === "") return {};
  const pairs = typeof map === "string" ? map.split(",").map((p) => p.split(/=(.*)/s).slice(0, 2)) : Object.entries(map);
  const out = {};
  for (const [role, name] of pairs) {
    if (name === undefined || norm(role) === "" || norm(name) === "") {
      problems.push("--map takes role=name pairs separated by commas, for example --map action=lapis,ink=graphite.");
      return {};
    }
    const r = norm(role);
    if (!ROLES.includes(r.replace(/ dark$/, ""))) {
      problems.push(`--map names the role "${String(role).trim()}", which is not a role. Roles: ${ROLES.join(", ")}, and each of them followed by " dark".`);
      continue;
    }
    out[r] = String(name).trim();
  }
  return out;
}

// A font name as a font-family value: a name with a comma is a family list already; a bare name is quoted and
// followed by the generic family of its role.
const fontValue = (name, generic = "sans-serif") => (name.includes(",") ? name : `"${name}", ${generic}`);

// Light and dark values of every --lz-* token from ## Brand; problems are collected, not thrown.
export function resolveTheme(brand, mapArg, problems) {
  const map = readMap(mapArg, problems);
  const colors = (brand?.colors ?? []).filter((c) => c.name !== "");
  const byName = (name) => colors.find((c) => norm(c.name) === norm(name))?.hex;
  for (const [role, name] of Object.entries(map)) {
    if (byName(name) === undefined) {
      problems.push(`--map ${role}=${name} names a color that is not in ## Brand. Brand colors: ${colors.length > 0 ? colors.map((c) => c.name).join(", ") : "none"}.`);
    }
  }
  const pick = (role) => (map[role] !== undefined ? byName(map[role]) : byName(role));

  const light = {};
  for (const role of REQUIRED) {
    light[role] = pick(role);
    if (light[role] === undefined && map[role] === undefined) {
      problems.push(`## Brand has no color for ${role}. Add a line such as "- Color: ${role} ${EXAMPLE[role]}", or map one with --map ${role}=<name>.`);
    }
  }
  const accent = pick("accent");

  // A dark value: the color mapped to "<role> dark", else the one named "<role> dark", else, for a role mapped
  // to name N, the one named "N dark".
  const dark = {};
  for (const role of ROLES) {
    dark[role] = pick(`${role} dark`) ?? (map[role] !== undefined ? byName(`${map[role]} dark`) : undefined);
  }
  const hasDark = ROLES.some((r) => dark[r] !== undefined);
  if (hasDark) {
    for (const role of REQUIRED) {
      if (dark[role] === undefined && map[`${role} dark`] === undefined) {
        problems.push(`## Brand has dark colors, but none for ${role} dark. Add a line such as "- Color: ${role} dark ${EXAMPLE[`${role} dark`]}", or map one with --map "${role} dark=<name>".`);
      }
    }
  }

  const display = brandFont(brand, "display");
  const text = brandFont(brand, "text");
  const code = brandFont(brand, "code");
  if (display === null && text === null) {
    problems.push('## Brand has no font. Add a line such as "- Font: Inter", which serves both display and text, or one Font with (display) and one with (text).');
  } else {
    for (const [role, name] of [["display", display], ["text", text]]) {
      if (name === null) problems.push(`## Brand has no font for ${role}. Add a line such as "- Font: Inter (${role})", or a Font with no role, which serves both.`);
    }
  }
  if (problems.length > 0) return null;

  const actionInk = (set) => (ratioOf(set.ink, set.action) >= ratioOf(set.paper, set.action) ? set.ink : set.paper);
  const tokens = {
    "--lz-ink": light.ink,
    "--lz-paper": light.paper,
    "--lz-action": light.action,
    "--lz-action-ink": actionInk(light),
    ...(accent !== undefined ? { "--lz-accent": accent } : {}),
    "--lz-font-display": fontValue(display),
    "--lz-font-text": fontValue(text),
    // The code font: the Brand (code) Font, else the system's monospace face (ui-monospace), then the browser's.
    "--lz-font-code": code === null ? "ui-monospace, monospace" : fontValue(code, "ui-monospace, monospace"),
  };
  const darkTokens = hasDark
    ? {
        "--lz-ink": dark.ink,
        "--lz-paper": dark.paper,
        "--lz-action": dark.action,
        "--lz-action-ink": actionInk(dark),
        ...(dark.accent !== undefined ? { "--lz-accent": dark.accent } : {}),
      }
    : null;
  return { light: tokens, dark: darkTokens, darkNames: colors.filter((c) => / dark$/.test(norm(c.name))).map((c) => c.name) };
}

// The light --lz-* values from ## Brand: roles by Color name (case-insensitive, --map wins), fonts by role, and
// --lz-action-ink as the Brand ink or paper with the higher contrast on the action color.
export function resolveTokens(brand, map) {
  const problems = [];
  const theme = resolveTheme(brand, map, problems);
  if (!theme) throw new AddInputError(problems);
  return theme.light;
}

const block = (selector, tokens, indent = "") =>
  `${indent}${selector} {\n${Object.entries(tokens).map(([k, v]) => `${indent}  ${k}: ${v};\n`).join("")}${indent}}\n`;

// The token CSS: the colors, fonts and look on the scope; the dark colors under the scheme query (unless the page
// says light) and under data-theme. A look whose ground is dark opens dark, and data-theme="light" pins the light
// colors.
export function tokensCss(look, scope) {
  const inside = (root) => (scope ? `${root} ${scope}` : root);
  let css = block(scope ?? ":root", look.tokens);
  if (look.dark) {
    css += `@media (prefers-color-scheme: dark) {\n${block(inside(':root:not([data-theme="light"])'), look.dark, "  ")}}\n`;
    css += block(inside(':root[data-theme="dark"]'), look.dark);
  }
  if (look.light) css += block(inside(':root[data-theme="light"]'), look.light);
  // Each ground a piece sits on (data-lz-ground): its colors and surfaces in the mode the page opens in, the tokens
  // mixed from them, then its colors in the page's other mode. In a file the piece inherits the page's blocks, so a
  // mode block that changes nothing is left out; inline, each one follows the scope's own block, which it outranks.
  for (const [g, modes] of Object.entries(look.grounds ?? {})) {
    const on = scope ? `${scope}[data-lz-ground="${g}"]` : `[data-lz-ground="${g}"]`;
    const [first, other] = look.light ? [modes.dark, modes.light] : [modes.light, modes.dark];
    css += block(on, { ...first, ...mixedFromColors(look.tokens) });
    const colors = (set) => Object.fromEntries(Object.entries(set).filter(([k]) => !k.startsWith("--lz-surface-")));
    const differs = (set) => Boolean(set) && (scope || Object.entries(colors(set)).some(([k, v]) => first[k] !== v));
    if (look.dark && differs(other)) {
      css += `@media (prefers-color-scheme: dark) {\n${block(`:root:not([data-theme="light"]) ${on}`, colors(other), "  ")}}\n`;
      css += block(`:root[data-theme="dark"] ${on}`, colors(other));
    }
    if (look.light && differs(other)) css += block(`:root[data-theme="light"] ${on}`, colors(other));
  }
  return css;
}

// The root's data-lz-ground set to the ground (added at the end of the opening tag when the markup has none).
export function withGround(html, ground) {
  const open = html.match(/^<[a-z][a-z0-9-]*\b[^>]*>/i)[0];
  const set = /\sdata-lz-ground=(["'])[^"']*\1/.test(open)
    ? open.replace(/(\sdata-lz-ground=)(["'])[^"']*\2/, `$1"${ground}"`)
    : open.replace(/\s*(\/?)>$/, ` data-lz-ground="${ground}"$1>`);
  return set + html.slice(open.length);
}

// Line endings are read as LF, so a checkout that turns them into CRLF still matches its note.
const digest = (text) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex").slice(0, 16);
const withNote = (label, text) => `/* Lazuli ${label} ${VERSION} sha256-${digest(text)} */\n${text}`;
const NOTE = /^\/\* Lazuli .+ sha256-([0-9a-f]{16}) \*\/\r?\n/;

// Why the file may not be replaced without --force; null when it is absent or still holds the text its note
// was written for.
async function refusal(file, shown) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
  const m = NOTE.exec(text);
  if (m === null) return `${shown} has no Lazuli note on its first line, so add did not write it; nothing was written. Use --force to replace it.`;
  if (digest(text.slice(m[0].length)) !== m[1]) {
    return `${shown} was edited by hand (its content no longer matches the note on its first line); nothing was written. Use --force to replace it.`;
  }
  return null;
}

const slotsOf = (html) => [...new Set([...html.matchAll(/\{\{([a-z0-9-]+)\}\}/gi)].map((m) => m[1]))];
// Single quotes are literal in bash and PowerShell; the loader refuses a variant whose effect or check holds one.
const quoted = (s) => `'${s}'`;

export async function readKit(componentsDir) {
  const { rules } = await loadKit({ dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR] });
  const dir = componentsDir ?? process.env.LAZULI_COMPONENTS_DIR ?? KIT_COMPONENTS_DIR;
  const { elements, problems: elementProblems } = await loadElements({ dir: path.join(dir, "elements"), rules });
  const { pieces, problems } = await loadPieces({ dir, rules, elements });
  return { rules, pieces, elements, problems: [...problems, ...elementProblems] };
}

// The sections of Lazuli 1.1. A project whose pages or lazuli/ folder hold one of them was made with 1.1.
export const SECTIONS_1_1 = ["hero", "proof", "offer", "cta", "testimonial", "gallery"];

async function readOrNull(file) {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if (err?.code === "ENOENT" || err?.code === "EISDIR") return null;
    throw err;
  }
}

// True when a goal's Target page or an HTML page of the project folder or of the --into folder (not their
// sub-folders) holds a 1.1 section, or <into>/lazuli/ holds a file add wrote for one. A 1.2 page
// whose ## Look was deleted also holds those sections and is read as 1.1: it gets Classic, which is safe.
export async function holds11(md, cwd, into) {
  const piece = new RegExp(`data-piece\\s*=\\s*["']?(?:${SECTIONS_1_1.join("|")})["'\\s>]`);
  for (const goal of md.goals) {
    const target = goal.target?.trim();
    if (!target || target.includes("://") || target.includes("*")) continue;
    const page = await readOrNull(path.resolve(cwd, target));
    if (page !== null && piece.test(page)) return true;
  }
  for (const folder of new Set([path.resolve(cwd), path.resolve(cwd, into ?? ".")])) {
    const names = await readdir(folder).catch(() => []);
    for (const name of names.filter((n) => /\.html?$/i.test(n))) {
      const page = await readOrNull(path.join(folder, name));
      if (page !== null && piece.test(page)) return true;
    }
  }
  const dir = path.resolve(cwd, into ?? ".", "lazuli");
  for (const id of SECTIONS_1_1) {
    const first = (await readOrNull(path.join(dir, `${id}.css`)))?.split(/\r?\n/, 1)[0] ?? "";
    if (new RegExp(`^/\\* Lazuli ${id}(?: variant \\S+)? \\S+ sha256-[0-9a-f]{16} \\*/$`).test(first)) return true;
  }
  return false;
}

// --look as a preset name, axis=value pairs, or a preset followed by pairs: { preset, axes }.
function readLookArg(arg, data) {
  const problems = [];
  const out = { preset: null, axes: {} };
  const items = String(arg).split(",").map((s) => s.trim()).filter((s) => s !== "");
  if (items.length === 0) problems.push("--look takes a preset or axis=value pairs, for example --look Studio or --look shape=pill,ground=dark.");
  for (const item of items) {
    const [key, value] = item.includes("=") ? item.split("=").map((s) => s.trim()) : ["preset", item];
    const k = key.toLowerCase();
    if (k === "preset") {
      const name = Object.keys(data.presets).find((p) => p.toLowerCase() === value.toLowerCase());
      if (name === undefined) problems.push(`--look names the preset "${value}", which is not a preset. Presets: ${Object.keys(data.presets).join(", ")}.`);
      else if (out.preset !== null) problems.push("--look takes one preset.");
      else out.preset = name;
    } else if (!AXES.includes(k)) {
      problems.push(`--look names the axis "${key}", which is not an axis. Axes: ${AXES.join(", ")}.`);
    } else if (data.axes[k][value.toLowerCase()] === undefined) {
      problems.push(`--look ${k}=${value}: the ${k} values are ${Object.keys(data.axes[k]).join(", ")}.`);
    } else {
      out.axes[k] = value.toLowerCase();
    }
  }
  if (problems.length > 0) throw new AddInputError(problems);
  return out;
}

const lazuliMdFile = (cwd) => ["LAZULI.md", "lazuli.md"].map((n) => path.join(cwd, n)).find((f) => existsSync(f));

// The look of the project and where it came from, the lines to write under ## Look (null: nothing to write)
// and the note that says so; the proposals instead when director mode has to ask.
async function pickLook({ md, lookFlag, theme, cwd, into, inline, data, home }) {
  const flag = lookFlag !== undefined ? readLookArg(lookFlag, data) : null;
  // --inline writes no file, LAZULI.md included, and says so.
  const kept = inline ? "used" : "written";
  const unchanged = inline ? " --inline writes no file, so LAZULI.md is unchanged." : "";
  const full = (axes) => Object.fromEntries(AXES.map((a) => [a, axes?.[a] ?? data.presets.Classic[a]]));
  if (flag && !md.look.axes) {
    // A missing or empty ## Look gets the look given, and says so.
    const axes = { ...(flag.preset ? data.presets[flag.preset] : {}), ...flag.axes };
    return {
      lookIn: { axes, preset: flag.preset, history: md.look.history },
      source: "flag",
      write: flag,
      note: `No ## Look in LAZULI.md, so the look given with --look was ${kept}: ${axisValues(full(axes))}.${unchanged}`,
    };
  }
  if (flag) {
    // A ## Look already written is changed only where --look says something else, in place, and every line written
    // by hand that --look does not name stays (changeLook in src/project/log.mjs). The look used is the one the
    // changed ## Look reads, so the tokens and LAZULI.md agree.
    const text = await readFile(lazuliMdFile(cwd), "utf8");
    const before = full(md.look.axes);
    // Under the same preset, an axis --look gives that the look already has needs no line.
    const samePreset = flag.preset === null || flag.preset === md.look.preset;
    const asked = samePreset ? { preset: flag.preset, axes: Object.fromEntries(Object.entries(flag.axes).filter(([k, v]) => v !== before[k])) } : flag;
    const changed = changeLook(text, asked);
    if (changed === text) return { lookIn: md.look, source: "flag", write: null };
    const now = parseLazuliMd(changed).look;
    const after = full(now.axes);
    const parts = [];
    let tail = "";
    if (now.preset !== md.look.preset) {
      parts.push(md.look.preset ? `preset ${md.look.preset} to ${now.preset}` : `preset ${now.preset} put before the axis lines, which still change it`);
      for (const k of Object.keys(flag.axes)) if (before[k] !== after[k]) parts.push(`${k} ${before[k]} to ${after[k]}`);
      // The axis lines written by hand after the last preset line still apply; the ones above it are overridden.
      const lines = lookLines(changed);
      const last = lines.map((l) => l.key).lastIndexOf("preset");
      const show = (list) => list.map((l) => `- ${l.key}: ${l.value}`).join(", ");
      const apply = lines.slice(last + 1).filter((l) => flag.axes[l.key] === undefined);
      const overridden = lines.slice(0, last).filter((l) => l.key !== "preset");
      if (md.look.preset && apply.length > 0) tail += ` These lines written after the preset still apply: ${show(apply)}.`;
      if (overridden.length > 0) tail += ` These lines written before the preset are overridden by it: ${show(overridden)}.`;
      tail += ` The look is now ${axisValues(after)}.`;
    } else {
      for (const k of AXES) if (before[k] !== after[k]) parts.push(`${k} ${before[k]} to ${after[k]}`);
    }
    // The note names only what changes the look as parsed; a rewrite that changes nothing there is not written.
    if (parts.length === 0) return { lookIn: md.look, source: "flag", write: null };
    const head = inline ? "--look changes ## Look" : "--look changed ## Look in LAZULI.md";
    return {
      lookIn: { ...now, history: md.look.history },
      source: "flag",
      text: changed,
      note: `${head}: ${parts.join(", ")}.${tail}${unchanged}`,
    };
  }
  if (md.look.axes) return { lookIn: md.look, source: "LAZULI.md", write: null };
  if (await holds11(md, cwd, into)) {
    return {
      lookIn: { axes: data.presets.Classic, preset: "Classic", history: md.look.history },
      source: "classic",
      write: { preset: "Classic", axes: {} },
      note: `No ## Look in LAZULI.md and this project holds Lazuli 1.1 pieces, so the Classic look was ${kept}; lazuli suggest-look offers new looks.${unchanged}`,
    };
  }
  // The looks suggest-look proposes, far from the person's recent projects.
  const { proposals, notes, seed } = await projectLooks({ cwd, home, brand: md.brand, theme, data });
  if (md.mode !== "delegate") return { proposals, notes, seed };
  const chosen = proposals[0];
  return {
    lookIn: { axes: chosen.axes, preset: chosen.preset, history: md.look.history },
    source: "chosen",
    write: chosen.preset ? { preset: chosen.preset, axes: {} } : { preset: null, axes: chosen.axes },
    notes,
    note: `No ## Look in LAZULI.md, so ${lookName(chosen)} was chosen and ${kept}: ${axisValues(chosen.axes)}. It is the first of the three looks lazuli suggest-look --seed ${seed} gives.${unchanged}`,
  };
}

// The root's data-form set to the form (added after data-element when the markup has none).
export function withForm(html, form) {
  const open = html.match(/^<[a-z][a-z0-9-]*\b[^>]*>/i)[0];
  const set = /\sdata-form=(["'])[^"']*\1/.test(open)
    ? open.replace(/(\sdata-form=)(["'])[^"']*\2/, `$1"${form}"`)
    : open.replace(/(\sdata-element=(["'])[^"']*\2)/, `$1 data-form="${form}"`);
  return set + html.slice(open.length);
}

// The ES module is written into the project (it also sets window.lazuliMotion); --inline embeds the classic build.
const RUNTIME = new URL("../../components/runtime/lazuli-motion.js", import.meta.url);
const RUNTIME_CLASSIC = new URL("../../components/runtime/lazuli-motion.classic.js", import.meta.url);
const stripLead = (html) => html.trim().replace(/^(?:<!--[\s\S]*?-->\s*)+/, "");

// piece names an element or a section. home is the folder of the person's history, read to choose a look.
export async function add({ piece, form, layout, variant, look: lookFlag, ground: groundFlag, into, inline = false, map, force = false, cwd = process.cwd(), componentsDir, home = lazuliHome() } = {}) {
  if (inline && (into !== undefined || force)) {
    throw new AddInputError([`--inline writes no file, so it takes no ${into !== undefined ? "--into" : "--force"}.`]);
  }
  const { rules, pieces, elements, problems: kitProblems } = await readKit(componentsDir);
  const element = elements.find((e) => e.id === piece);
  const found = element ?? pieces.find((p) => p.id === piece);
  if (element && pieces.some((p) => p.id === piece)) {
    throw new AddInputError([`"${piece}" names both an element and a section in this catalog, so add cannot tell which to place.`]);
  }
  if (!found) {
    const own = kitProblems.filter((p) => p.startsWith(`${piece}:`));
    const names = (list) => (list.length > 0 ? list.map((p) => p.id).join(", ") : "none");
    throw new AddInputError(own.length > 0 ? own : [`Unknown element or section "${piece}". Elements: ${names(elements)}. Sections: ${names(pieces)}.`]);
  }
  const kind = element ? "Element" : "Section";
  let formHtml = null;
  let chosenLayout = null;
  if (element) {
    if (layout !== undefined) throw new AddInputError([`--layout goes with a section; ${found.id} is an element, which takes --form.`]);
    const f = form === undefined ? found.forms[0] : found.forms.find((x) => x.id === form);
    if (!f) throw new AddInputError([`Element ${found.id} has no form "${form}". Forms: ${found.forms.map((x) => x.id).join(", ")}.`]);
    form = f.id;
    formHtml = f.html;
  } else {
    if (form !== undefined) throw new AddInputError([`--form goes with an element; ${found.id} is a section, which takes --layout.`]);
    chosenLayout = layout === undefined ? found.layouts[0] : found.layouts.find((l) => l.id === layout);
    if (!chosenLayout) {
      throw new AddInputError([`Section ${found.id} has no layout "${layout}". Layouts: ${found.layouts.map((l) => l.id).join(", ")}.`]);
    }
  }
  let chosen = null;
  if (variant !== undefined) {
    chosen = found.variants.find((v) => v.id === variant);
    if (!chosen) {
      throw new AddInputError([`${kind} ${found.id} has no variant "${variant}". Variants: ${found.variants.length > 0 ? found.variants.map((v) => v.id).join(", ") : "none"}.`]);
    }
  }

  // The first layout is the default: the section's own markup and CSS. A variant with markup of its own takes the
  // layout's markup for it (variants/<variant>.html on the default, layouts/<layout>/<variant>.html on another).
  const otherLayout = chosenLayout && chosenLayout !== found.layouts[0] ? chosenLayout : null;
  if (chosen && chosenLayout && !chosenLayout.variants.includes(chosen.id)) {
    const listed = chosenLayout.variants.length > 0 ? chosenLayout.variants.join(", ") : "none";
    throw new AddInputError([`Section ${found.id}, layout ${chosenLayout.id}, takes no variant "${chosen.id}". Variants for this layout: ${listed}.`]);
  }
  if (chosen?.html && formHtml) {
    throw new AddInputError([`Element ${found.id}: variant ${chosen.id} has its own markup and form ${form} has its own markup (forms/${form}.html), so add cannot use both. Add the variant with another form, or the form without the variant.`]);
  }

  // The ground the piece sits on: --ground, else the variant's ground:, else the page's (nothing is marked).
  const groundValues = Object.keys(kitLook().axes.ground);
  if (groundFlag !== undefined && element) {
    throw new AddInputError(["--ground puts a section on its own ground; an element takes the ground of what it sits in."]);
  }
  if (groundFlag !== undefined && !groundValues.includes(groundFlag)) {
    throw new AddInputError([`--ground ${groundFlag}: the ground values are ${groundValues.join(", ")}.`]);
  }
  const ground = groundFlag ?? chosen?.ground ?? null;
  const groundWho = groundFlag !== undefined ? "--ground dark puts the piece on the dark pair" : `Variant ${chosen?.id} puts the piece on the dark pair (ground: dark)`;

  const md = await readLazuliMd(cwd);
  if (!md) throw new AddInputError(["No LAZULI.md here. Run lazuli start-project first, then write the Brand colors and fonts in it."]);
  const problems = [];
  const theme = resolveTheme(md.brand, map, problems);
  if (!theme) throw new AddInputError(problems);

  const data = kitLook();
  const picked = await pickLook({ md, lookFlag, theme, cwd, into, inline, data, home });
  if (picked.proposals) {
    return {
      written: [],
      markup: "",
      slots: [],
      recordBreak: null,
      contrast: null,
      notes: [
        ...picked.notes,
        md.mode === "director"
          ? `No ## Look in LAZULI.md and the mode is director, so nothing was written. Three looks for this project (lazuli suggest-look --seed ${picked.seed} gives the same three):`
          : `No ## Look in LAZULI.md and ## Mode does not say director or delegate, so add asks as in director mode and nothing was written. Three looks for this project (lazuli suggest-look --seed ${picked.seed} gives the same three):`,
        ...picked.proposals.map((p) => `--look ${lookArg(p)}: ${axisValues(p.axes)}`),
        "Run add again with the look the person chooses, or with --look axis=value,... for a look of their own.",
      ],
      look: null,
      proposals: picked.proposals,
      exit: 2,
    };
  }
  const { lookIn } = picked;
  const look = resolveLook(lookIn, { brand: md.brand, theme, problems: md.problems });
  const onGround = ground ? pieceGround(theme, ground, data, groundWho) : null;
  const axes = Object.fromEntries(AXES.map((a) => [a, lookIn.axes[a] ?? data.presets.Classic[a]]));

  const notes = md.problems.filter((p) => p.startsWith("Brand:") || p.startsWith("Look:"));
  if (picked.notes) notes.push(...picked.notes);
  if (picked.note) notes.push(picked.note);
  if (!theme.dark && theme.darkNames.length > 0) {
    notes.push(`## Brand has dark colors (${theme.darkNames.join(", ")}), but none of them is read for ink, paper or action, so the piece renders light only. Name them "<role> dark", or map them with --map "ink dark=<name>".`);
  } else if (!theme.dark) {
    notes.push('No dark colors in ## Brand, so the piece renders light only. Add lines such as "- Color: paper dark #111318" for ink, paper and action.');
  } else if (axes.ground === "dark") {
    notes.push('The piece opens dark; <html data-theme="light"> pins it to light.');
  } else {
    notes.push('The piece follows the visitor\'s light or dark setting. On a site that is light only, <html data-theme="light"> pins it to light.');
  }
  const minimum = rules.find((r) => r.id === "RV2")?.threshold?.normal;
  const check = (tokens, scheme) => {
    const raw = ratioOf(tokens["--lz-action-ink"], tokens["--lz-action"]);
    const ratio = Math.floor(raw * 100) / 100;
    const passes = raw >= minimum;
    if (!passes) notes.push(`Action text contrast is ${ratio}:1 on ${tokens["--lz-action"]}${scheme}, under ${minimum} (RV2); check-design will fail it.`);
    return { ratio, passes };
  };
  // A section on ground light or dark shows that pair's action alone.
  const contrast = ground === "dark" ? check(theme.dark, " in dark") : check(theme.light, "");
  if (theme.dark && ground !== "light" && ground !== "dark") contrast.dark = check(theme.dark, " in dark");
  notes.push(...look.notes);
  let html;
  if (element) {
    html = stripLead(chosen?.html ?? formHtml ?? found.html);
    if (chosen?.html || !formHtml) html = withForm(html, form);
  } else {
    html = stripLead((chosen && chosenLayout.variantHtml[chosen.id]) ?? chosenLayout.html);
    if (!/^<section\b[^>]*>/i.test(html)) throw new AddInputError([`${found.id}: the markup does not open with <section data-piece="${found.id}">, so add cannot place it.`]);
  }
  if (ground) {
    html = withGround(html, ground);
    const who = groundFlag !== undefined ? "The piece" : `Variant ${chosen.id}`;
    const keeps = ground === "light" || ground === "dark" ? `it keeps the ${ground} colors in every mode` : "it follows the page's light or dark mode";
    notes.push(`${who} sits on ground ${ground}: data-lz-ground="${ground}" marks its outer element, ${inline ? "its style holds the ground scoped to the piece" : `the token CSS holds the ground under [data-lz-ground="${ground}"]`}, and ${keeps}.`);
  }
  const open = html.match(/^<[a-z][a-z0-9-]*\b[^>]*>/i)[0];
  // A section's CSS is its default CSS, then its layout's, then its variant's.
  const ownCss = `${[found.css, otherLayout?.css, chosen?.css].filter((c) => c).map((c) => c.trimEnd()).join("\n\n")}\n`;
  // An element form listed under no-script-forms needs no script, so neither the script nor the runtime comes with it.
  const scripted = element ? element.script && !(element.noScriptForms ?? []).includes(form) : false;
  const js = element ? (scripted ? found.js : null) : chosenLayout?.script ? found.js : null;
  // The elements this one uses (a field's field-message), or a section layout is made of, come with it: their CSS
  // before its own, their scripts first. A section brings only the layout's elements its chosen markup holds, so a
  // variant's own markup that drops one (a quiet action with no button) leaves its files out.
  const held = (e) => new RegExp(`data-element="${e.id}"`).test(html);
  const deps = element ? element.deps ?? [] : withDeps((chosenLayout?.uses ?? []).filter(held));
  // The ground sets the ink, the paper and the surfaces, so their text pairs are read on it; the tokens are still
  // written. The action pair is read above. Ink on a surface is read only where the CSS written here paints on that
  // surface: the 1.1 pieces under Classic never do.
  // A piece on its own ground is read on that ground: a light or dark one holds one pair in every mode.
  const g = onGround ?? groundColors(theme, axes.ground);
  const css = [...deps.map((d) => d.css), ownCss].join("\n");
  const painted = (p) => p.pair === "ink on paper" || css.includes(`--lz-${p.pair.slice("ink on ".length)}`);
  const sets = ground === "light" || ground === "dark" ? [[g.light, ""]] : [[g.light, ""], [g.dark, " in dark"]];
  for (const [colors, scheme] of sets) {
    if (!colors) continue;
    for (const p of contrastPairs(colors).filter((p) => p.pair !== "action-ink on action" && p.ratio < minimum && painted(p))) {
      notes.push(`Text contrast of ${p.pair} is ${Math.floor(p.ratio * 100) / 100}:1 under ground ${ground ?? axes.ground}${scheme}, under ${minimum} (RV2); check-design will fail it.`);
    }
  }
  const depJs = deps.filter((d) => d.script && d.js);
  const runtime = [...(element && (scripted || !element.script) ? [element] : []), ...deps].some((e) => e.script || e.motion) ? await readFile(inline ? RUNTIME_CLASSIC : RUNTIME, "utf8") : null;
  if (runtime && axes.motion === "still") {
    notes.push('The look\'s motion is still: put data-lz-motion="still" on <html>, so the motion runtime keeps every element at rest.');
  }
  // In the manifest's order, only those the markup holds.
  const marked = slotsOf(html);
  const slots = [...found.slots.filter((s) => marked.includes(s)), ...marked.filter((s) => !found.slots.includes(s))];
  const recordBreak = chosen
    ? `lazuli record-break --rule ${chosen.breaks} --piece '<goal>' --effect ${quoted(chosen.effect)} --check ${quoted(chosen.check)} --status trying`
    : null;
  const own = element ? "element" : "piece";
  const effectLine = chosen
    ? chosen.effectSource === "piece"
      ? `The effect is the ${own}'s own, written in its ${own}.yaml.`
      : `The effect is the break_effect of rule ${chosen.breaks}.`
    : null;
  const result = { written: [], markup: html, slots, recordBreak, contrast, notes, effectLine, look: { axes, source: picked.source }, scripts: [], exit: 0 };

  if (inline) {
    if (element) {
      // The tokens, the element, then the classic runtime and the element script, so the page works from disk.
      const depCss = deps.map((d) => `${d.css.trimEnd()}\n\n`).join("");
      const style = `<style>\n${tokensCss({ ...look, grounds: onGround ? { [ground]: onGround } : {} }, `[data-element="${found.id}"]`)}${depCss}${ownCss}</style>`;
      const scripts = [runtime, ...depJs.map((d) => d.js), js].filter((s) => s !== null).map((s) => `<script>\n${s.trimEnd()}\n</script>`);
      result.markup = [style, html, ...scripts].join("\n");
    } else {
      // The tokens, the elements the layout is made of and the section CSS inside the section; the classic runtime
      // and the element scripts after it, then the section's own script.
      const depCss = deps.map((d) => `${d.css.trimEnd()}\n\n`).join("");
      const style = `<style>\n${tokensCss({ ...look, grounds: onGround ? { [ground]: onGround } : {} }, `section[data-piece="${found.id}"]`)}${depCss}${ownCss}</style>`;
      const scripts = [runtime, ...depJs.map((d) => d.js), js].filter((s) => s !== null).map((s) => `<script>\n${s.trimEnd()}\n</script>`);
      result.markup = [`${open}\n${style}${html.slice(open.length)}`, ...scripts].join("\n");
    }
    return result;
  }

  const base = path.resolve(cwd, into ?? ".");
  const dir = path.join(base, "lazuli");
  const label = [found.id, ...(otherLayout ? ["layout", otherLayout.id] : []), ...(chosen ? ["variant", chosen.id] : [])].join(" ");
  // The grounds in use: those tokens.css already holds, and this piece's.
  const inUse = new Set([...((await readOrNull(path.join(dir, "tokens.css"))) ?? "").matchAll(/\[data-lz-ground="([a-z]+)"\] \{/g)].map((m) => m[1]));
  if (ground) inUse.add(ground);
  const grounds = {};
  for (const name of groundValues.filter((v) => inUse.has(v))) {
    grounds[name] = name === ground ? onGround : pieceGround(theme, name, data, "tokens.css holds ground dark, which puts its pieces on the dark pair");
  }
  const files = [
    [path.join(dir, "tokens.css"), withNote("tokens", tokensCss({ ...look, grounds }))],
    ...deps.map((d) => [path.join(dir, `${d.id}.css`), withNote(d.id, `${d.css.trimEnd()}\n`)]),
    [path.join(dir, `${found.id}.css`), withNote(label, ownCss)],
    ...(runtime ? [[path.join(dir, "lazuli-motion.js"), withNote("lazuli-motion", runtime)]] : []),
    ...depJs.map((d) => [path.join(dir, `${d.id}.js`), withNote(d.id, d.js)]),
    ...(js ? [[path.join(dir, `${found.id}.js`), withNote(found.id, js)]] : []),
  ];
  if (!force) {
    const edited = [];
    for (const [file] of files) {
      const why = await refusal(file, path.relative(cwd, file));
      if (why) edited.push(why);
    }
    if (edited.length > 0) throw new AddInputError(edited);
  }
  // The ## Look lines are worked out before any file is written, so a refusal leaves everything as it was.
  let mdWrite = null;
  if (picked.text) {
    mdWrite = [lazuliMdFile(cwd), picked.text];
  } else if (picked.write) {
    const file = lazuliMdFile(cwd);
    try {
      mdWrite = [file, writeLook(await readFile(file, "utf8"), picked.write)];
    } catch (err) {
      if (err?.code === "LOG_INPUT") throw new AddInputError(err.problems);
      throw err;
    }
  }
  await mkdir(dir, { recursive: true });
  for (const [file, text] of files) {
    await writeFile(file, text);
    result.written.push(file);
  }
  if (mdWrite) await writeFile(mdWrite[0], mdWrite[1]);
  const rel = (f) => path.relative(base, f).split(path.sep).join("/");
  // An element's or a layout's stylesheets in the order to link them: the tokens, the elements it uses, its own.
  if (element || deps.length > 0) result.stylesheets = result.written.filter((f) => f.endsWith(".css")).map(rel);
  result.scripts = result.written.filter((f) => f.endsWith(".js")).map(rel);
  return result;
}

// What add prints on stderr after the notes: the slots to fill, the action mark, for an element or a layout made of
// elements the stylesheets to link and the scripts to load and, for a variant, the record-break command and where
// its effect comes from. Stdout carries the markup alone, so pasting stdout never pastes these lines into the page.
export function formatAdd(r) {
  const lines = [];
  if (r.slots.length > 0) lines.push(`Fill these slots with real copy: ${r.slots.join(", ")}`);
  if (r.slots.some((s) => /(^|-)action(-|$)/.test(s))) lines.push("Mark the main action with data-primary.");
  if (r.stylesheets?.length > 0) lines.push(`Link the stylesheets in this order: ${r.stylesheets.join(", ")}`);
  if (r.scripts?.length > 0) lines.push(`Load the scripts in this order: ${r.scripts.map((s) => `<script type="module" src="${s}"></script>`).join(" ")}`);
  if (r.recordBreak) lines.push(r.recordBreak, r.effectLine);
  return lines.join("\n");
}

const variantsOf = (p) => p.variants.map((v) => ({ id: v.id, breaks: v.breaks, measured_by: v.measured_by }));
const variantLine = (p) => (p.variants.length > 0 ? p.variants.map((v) => `${v.id} (breaks ${v.breaks})`).join(", ") : "none");
// Each layout with the variants it takes: a variant is drawn on the layouts that list it, not on every one.
const layoutsOf = (p) => p.layouts.map((l) => ({ id: l.id, variants: l.variants }));
const layoutLine = (p) => p.layouts.map((l) => `${l.id} (${l.variants.length > 0 ? `variants ${l.variants.join(", ")}` : "no variant"})`).join(", ");

// The elements by family, then the sections, each with its forms or layouts and its variants: what the agent
// reads to propose one.
export async function listPieces({ componentsDir, json = false, warn = (line) => console.error(line) } = {}) {
  const { pieces, elements } = await readKit(componentsDir);
  const { recipes, problems: recipeProblems } = await loadRecipes({ dir: path.join(componentsDir ?? process.env.LAZULI_COMPONENTS_DIR ?? KIT_COMPONENTS_DIR, "recipes") });
  for (const p of recipeProblems) warn(`Recipe problem: ${p}`);
  const byFamily = [...elements].sort((a, b) => FAMILIES.indexOf(a.family) - FAMILIES.indexOf(b.family) || a.id.localeCompare(b.id));
  if (json) {
    return JSON.stringify(
      [
        ...byFamily.map((e) => ({ kind: "element", id: e.id, name: e.name, family: e.family, rules: e.rules, forms: e.forms.map((f) => f.id), variants: variantsOf(e) })),
        ...pieces.map((p) => ({ kind: "section", id: p.id, name: p.name, effect: p.effect, hypothesis: p.hypothesis, rules: p.rules, layouts: layoutsOf(p), variants: variantsOf(p) })),
        ...recipes.map((r) => ({ kind: "recipe", id: r.id, name: r.name, matches: r.matches, sections: r.sections })),
      ],
      null,
      2,
    );
  }
  const lines = [elements.length > 0 ? "Elements, by family:" : "Elements: none."];
  for (const family of FAMILIES) {
    const members = byFamily.filter((e) => e.family === family);
    if (members.length === 0) continue;
    lines.push(`  ${family}`);
    for (const e of members) {
      lines.push(`    ${e.id}  ${e.name}`, `      rules: ${e.rules.join(", ")}`, `      forms: ${e.forms.map((f) => f.id).join(", ")}`, `      variants: ${variantLine(e)}`);
    }
  }
  lines.push(pieces.length > 0 ? "Sections:" : "Sections: none.");
  for (const p of pieces) {
    lines.push(`  ${p.id}  ${p.effect}`, `    rules: ${p.rules.join(", ")}`, `    layouts: ${layoutLine(p)}`, `    variants: ${variantLine(p)}`);
  }
  if (recipes.length > 0) {
    lines.push("Recipes, by kind of site:");
    for (const r of recipes) {
      lines.push(`  ${r.id}  ${r.name}`, `    sections: ${r.sections.map((s) => (s.optional ? `${s.id} (optional)` : s.id)).join(", ")}`, `    matches: ${r.matches.join(", ")}`);
    }
  }
  return lines.join("\n");
}
