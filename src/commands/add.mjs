import { readFile, writeFile, mkdir } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import vm from "node:vm";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { KIT_COMPONENTS_DIR, loadPieces } from "../components/load.mjs";
import { brandFont, readLazuliMd } from "../project/lazuli-md.mjs";

const VERSION = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;
// WCAG 2 luminance and contrast ratio, the same library the page measurers use.
const contrastLib = vm.runInThisContext(readFileSync(new URL("../measure/in-page/contrast.js", import.meta.url), "utf8"));

export class AddInputError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "AddInputError";
    this.code = "ADD_INPUT";
    this.problems = problems;
  }
}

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

const fontValue = (name) => (name.includes(",") ? name : `"${name}", sans-serif`);

// Light and dark values of every --lz-* token from ## Brand; problems are collected, not thrown.
function resolveTheme(brand, mapArg, problems) {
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

// The token CSS: light on the scope, dark under the scheme query (unless the page says light) and under data-theme.
function tokensCss(theme, scope) {
  const inside = (root) => (scope ? `${root} ${scope}` : root);
  let css = block(scope ?? ":root", theme.light);
  if (theme.dark) {
    css += `@media (prefers-color-scheme: dark) {\n${block(inside(':root:not([data-theme="light"])'), theme.dark, "  ")}}\n`;
    css += block(inside(':root[data-theme="dark"]'), theme.dark);
  }
  return css;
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

async function readKit(componentsDir) {
  const { rules } = await loadKit({ dirs: [process.env.LAZULI_RULES_DIR ?? KIT_RULES_DIR] });
  const { pieces, problems } = await loadPieces({ dir: componentsDir ?? process.env.LAZULI_COMPONENTS_DIR ?? KIT_COMPONENTS_DIR, rules });
  return { rules, pieces, problems };
}

export async function add({ piece, variant, into, inline = false, map, force = false, cwd = process.cwd(), componentsDir } = {}) {
  if (inline && (into !== undefined || force)) {
    throw new AddInputError([`--inline writes no file, so it takes no ${into !== undefined ? "--into" : "--force"}.`]);
  }
  const { rules, pieces, problems: pieceProblems } = await readKit(componentsDir);
  const found = pieces.find((p) => p.id === piece);
  if (!found) {
    const own = pieceProblems.filter((p) => p.startsWith(`${piece}:`));
    throw new AddInputError(own.length > 0 ? own : [`Unknown piece "${piece}". Pieces: ${pieces.length > 0 ? pieces.map((p) => p.id).join(", ") : "none"}.`]);
  }
  let chosen = null;
  if (variant !== undefined) {
    chosen = found.variants.find((v) => v.id === variant);
    if (!chosen) {
      throw new AddInputError([`Piece ${found.id} has no variant "${variant}". Variants: ${found.variants.length > 0 ? found.variants.map((v) => v.id).join(", ") : "none"}.`]);
    }
  }

  const md = await readLazuliMd(cwd);
  if (!md) throw new AddInputError(["No LAZULI.md here. Run lazuli start-project first, then write the Brand colors and fonts in it."]);
  const problems = [];
  const theme = resolveTheme(md.brand, map, problems);
  if (!theme) throw new AddInputError(problems);

  const notes = md.problems.filter((p) => p.startsWith("Brand:"));
  if (!theme.dark && theme.darkNames.length > 0) {
    notes.push(`## Brand has dark colors (${theme.darkNames.join(", ")}), but none of them is read for ink, paper or action, so the piece renders light only. Name them "<role> dark", or map them with --map "ink dark=<name>".`);
  } else if (!theme.dark) {
    notes.push('No dark colors in ## Brand, so the piece renders light only. Add lines such as "- Color: paper dark #111318" for ink, paper and action.');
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
  const contrast = check(theme.light, "");
  if (theme.dark) contrast.dark = check(theme.dark, " in dark");

  const html = (chosen?.html ?? found.html).trim().replace(/^(?:<!--[\s\S]*?-->\s*)+/, "");
  const open = html.match(/^<section\b[^>]*>/i)?.[0];
  if (!open) throw new AddInputError([`${found.id}: the markup does not open with <section data-piece="${found.id}">, so add cannot place it.`]);
  const pieceCss = chosen ? `${found.css.trimEnd()}\n\n${chosen.css.trimEnd()}\n` : `${found.css.trimEnd()}\n`;
  // In the manifest's order, only those the markup holds.
  const marked = slotsOf(html);
  const slots = [...found.slots.filter((s) => marked.includes(s)), ...marked.filter((s) => !found.slots.includes(s))];
  const recordBreak = chosen
    ? `lazuli record-break --rule ${chosen.breaks} --piece '<goal>' --effect ${quoted(chosen.effect)} --check ${quoted(chosen.check)} --status trying`
    : null;
  const effectLine = chosen
    ? chosen.effectSource === "piece"
      ? "The effect is the piece's own, written in its piece.yaml."
      : `The effect is the break_effect of rule ${chosen.breaks}.`
    : null;
  const result = { written: [], markup: html, slots, recordBreak, contrast, notes, effectLine };

  if (inline) {
    const style = `<style>\n${tokensCss(theme, `section[data-piece="${found.id}"]`)}${pieceCss}</style>`;
    result.markup = `${open}\n${style}${html.slice(open.length)}`;
    return result;
  }

  const dir = path.resolve(cwd, into ?? ".", "lazuli");
  const files = [
    [path.join(dir, "tokens.css"), withNote("tokens", tokensCss(theme))],
    [path.join(dir, `${found.id}.css`), withNote(chosen ? `${found.id} variant ${chosen.id}` : found.id, pieceCss)],
  ];
  if (!force) {
    const edited = [];
    for (const [file] of files) {
      const why = await refusal(file, path.relative(cwd, file));
      if (why) edited.push(why);
    }
    if (edited.length > 0) throw new AddInputError(edited);
  }
  await mkdir(dir, { recursive: true });
  for (const [file, text] of files) {
    await writeFile(file, text);
    result.written.push(file);
  }
  return result;
}

// What add prints on stderr after the notes: the slots to fill, the action mark and, for a variant, the
// record-break command and where its effect comes from. Stdout carries the markup alone, so pasting stdout
// never pastes these lines into the page.
export function formatAdd(r) {
  const lines = [];
  if (r.slots.length > 0) lines.push(`Fill these slots with real copy: ${r.slots.join(", ")}`);
  if (r.slots.some((s) => /(^|-)action(-|$)/.test(s))) lines.push("Mark the main action with data-primary.");
  if (r.recordBreak) lines.push(r.recordBreak, r.effectLine);
  return lines.join("\n");
}

// Each piece with its effect, rules and variants: what the agent reads to propose a piece.
export async function listPieces({ componentsDir, json = false } = {}) {
  const { pieces } = await readKit(componentsDir);
  if (json) {
    return JSON.stringify(
      pieces.map((p) => ({
        id: p.id,
        name: p.name,
        effect: p.effect,
        hypothesis: p.hypothesis,
        rules: p.rules,
        variants: p.variants.map((v) => ({ id: v.id, breaks: v.breaks, measured_by: v.measured_by })),
      })),
      null,
      2,
    );
  }
  return pieces
    .map((p) =>
      [
        `${p.id}  ${p.effect}`,
        `  rules: ${p.rules.join(", ")}`,
        `  variants: ${p.variants.length > 0 ? p.variants.map((v) => `${v.id} (breaks ${v.breaks})`).join(", ") : "none"}`,
      ].join("\n"),
    )
    .join("\n");
}
