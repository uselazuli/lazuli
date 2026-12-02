import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";

export const KIT_COMPONENTS_DIR = fileURLToPath(new URL("../../components", import.meta.url));

// The text a manifest may hold in place of an effect: the variant then takes the broken rule's break_effect.
export const EFFECT_FROM_RULE = "from the rule's break_effect, unless written here";

const HYPOTHESIS_RE = /^CH\d{1,3}$/;
// The rules that grow the text (1.3 times, and a long Portuguese text): a default piece passes them, never lists them.
const LONG_TEXT_RULES = ["CR7", "CR8"];

const isText = (v) => typeof v === "string" && v.trim() !== "";
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isTextList = (v) => Array.isArray(v) && v.every(isText);

async function readOptional(file) {
  try {
    return (await readFile(file, "utf8")).replace(/^﻿/, "");
  } catch (err) {
    if (err?.code === "ENOENT") return null;
    throw err;
  }
}

// One <section data-piece="<id>"> (single or double quotes) and nothing around it (comments allowed).
export function isOneSection(html, id) {
  const text = html.replace(/<!--[\s\S]*?-->/g, "").trim();
  const open = text.match(/^<section\b[^>]*>/i);
  if (!open || !new RegExp(`\\sdata-piece=(["'])${id}\\1`).test(open[0])) return false;
  if (!/<\/section>$/i.test(text)) return false;
  let depth = 0;
  for (const m of text.matchAll(/<(\/?)section\b[^>]*>/gi)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0 && m.index + m[0].length !== text.length) return false;
  }
  return depth === 0;
}

function checkManifest(folder, m, byId) {
  const errs = [];
  const p = `${folder}:`;
  if (!isObject(m)) return [`${p} piece.yaml must be a mapping`];
  if (m.id !== folder) errs.push(`${p} id must equal the folder name ${folder}`);
  for (const key of ["name", "effect"]) if (!isText(m[key])) errs.push(`${p} ${key} must be a non-empty string`);
  if (!isText(m.hypothesis) || !HYPOTHESIS_RE.test(m.hypothesis)) errs.push(`${p} hypothesis must be an id like CH1`);
  for (const key of ["rules", "tokens", "slots"]) if (!isTextList(m[key])) errs.push(`${p} ${key} must be a list of names`);
  const unknown = (ids, field) => {
    for (const id of ids) if (!byId.has(id)) errs.push(`${p} unknown rule ${id} in ${field}`);
  };
  if (isTextList(m.rules)) unknown(m.rules, "rules");

  const defaults = m.defaults ?? {};
  if (!isObject(defaults)) {
    errs.push(`${p} defaults must be a mapping`);
  } else {
    for (const [key, d] of Object.entries(defaults)) {
      if (!isObject(d) || d.value === undefined) errs.push(`${p} defaults ${key} has no value`);
      if (!isObject(d) || !isText(d.source)) errs.push(`${p} defaults ${key} has no source`);
    }
  }

  const expected = m.expected;
  if (!isObject(expected) || !Array.isArray(expected.fail) || !Array.isArray(expected.hint)) {
    errs.push(`${p} expected needs a fail list and a hint list`);
  } else {
    if (expected.fail.length > 0) errs.push(`${p} expected.fail must stay empty`);
    if (!expected.hint.every((h) => isObject(h) && isText(h.rule) && isText(h.reason))) {
      errs.push(`${p} expected.hint needs a rule and a reason in each entry`);
    } else {
      unknown(expected.hint.map((h) => h.rule), "expected.hint");
      for (const id of LONG_TEXT_RULES) {
        if (expected.hint.some((h) => h.rule === id)) errs.push(`${p} expected.hint lists ${id}, but a default piece must hold longer text`);
      }
    }
  }

  if (!Array.isArray(m.variants)) {
    errs.push(`${p} variants must be a list`);
    return errs;
  }
  for (const v of m.variants) {
    if (!isObject(v) || !isText(v.id) || !isText(v.breaks) || !isText(v.check) || !isTextList(v.measured_by ?? [])) {
      errs.push(`${p} each variant needs an id, breaks, check and a measured_by list`);
      continue;
    }
    const broken = byId.get(v.breaks);
    if (!broken) {
      unknown([v.breaks], "breaks");
    } else if (broken.origin === "norm") {
      errs.push(`${p} variant ${v.id} breaks ${v.breaks}, a norm; a norm is never broken`);
    }
    // add prints the record-break command with each value in single quotes (literal in bash and PowerShell).
    const own = isText(v.effect) && v.effect.trim() !== EFFECT_FROM_RULE;
    if (own && v.effect.includes("'")) errs.push(`${p} variant ${v.id} has a single quote in its effect; add prints it inside single quotes, so write it without one`);
    if (v.check.includes("'")) errs.push(`${p} variant ${v.id} has a single quote in its check; add prints it inside single quotes, so write it without one`);
    if (!own && broken && String(broken.break_effect ?? "").includes("'")) {
      errs.push(`${p} variant ${v.id} takes the break_effect of ${v.breaks}, which holds a single quote; write an effect for the variant in piece.yaml without one`);
    }
    for (const id of v.measured_by ?? []) {
      const rule = byId.get(id);
      if (!rule) {
        unknown([id], "measured_by");
      } else if (!rule.measure || (rule.id !== v.breaks && !(rule.declared_by ?? []).includes(v.breaks))) {
        errs.push(`${p} variant ${v.id} names ${id} in measured_by, but ${id} does not measure the broken rule ${v.breaks}`);
      }
    }
  }
  return errs;
}

// Reads every piece folder under dir. A piece with a problem is left out and its problems are listed.
export async function loadPieces({ dir = KIT_COMPONENTS_DIR, rules } = {}) {
  const kitRules = rules ?? (await loadKit({ dirs: [KIT_RULES_DIR] })).rules;
  const byId = new Map(kitRules.map((r) => [r.id, r]));
  const pieces = [];
  const problems = [];
  const folders = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();

  for (const folder of folders) {
    const pieceDir = join(dir, folder);
    const text = await readOptional(join(pieceDir, "piece.yaml"));
    if (text === null) {
      problems.push(`${folder}: missing piece.yaml`);
      continue;
    }
    let m;
    try {
      m = YAML.parse(text);
    } catch (err) {
      problems.push(`${folder}: piece.yaml is not valid YAML (${err.message})`);
      continue;
    }
    const errs = checkManifest(folder, m, byId);
    const html = await readOptional(join(pieceDir, `${folder}.html`));
    const css = await readOptional(join(pieceDir, `${folder}.css`));
    if (html === null) errs.push(`${folder}: missing ${folder}.html`);
    else if (!isOneSection(html, folder)) errs.push(`${folder}: ${folder}.html is not one <section data-piece="${folder}">`);
    if (css === null) errs.push(`${folder}: missing ${folder}.css`);

    const variants = [];
    for (const v of Array.isArray(m?.variants) ? m.variants.filter((v) => isObject(v) && isText(v.id)) : []) {
      const vCss = await readOptional(join(pieceDir, "variants", `${v.id}.css`));
      const vHtml = await readOptional(join(pieceDir, "variants", `${v.id}.html`));
      if (vCss === null) errs.push(`${folder}: missing variants/${v.id}.css`);
      if (vHtml !== null && !isOneSection(vHtml, folder)) errs.push(`${folder}: variants/${v.id}.html is not one <section data-piece="${folder}">`);
      const own = isText(v.effect) && v.effect.trim() !== EFFECT_FROM_RULE;
      variants.push({
        id: v.id,
        breaks: v.breaks,
        effect: own ? v.effect.trim() : byId.get(v.breaks)?.break_effect,
        effectSource: own ? "piece" : "rule",
        check: v.check,
        measured_by: v.measured_by ?? [],
        css: vCss,
        html: vHtml,
      });
    }

    if (errs.length > 0) {
      problems.push(...errs);
      continue;
    }
    pieces.push({
      id: m.id,
      name: m.name,
      effect: m.effect,
      hypothesis: m.hypothesis,
      rules: m.rules,
      tokens: m.tokens,
      slots: m.slots,
      defaults: m.defaults ?? {},
      expected: { fail: [], hint: m.expected.hint.map((h) => ({ rule: h.rule, reason: h.reason })) },
      variants,
      dir: pieceDir,
      html,
      css,
    });
  }
  return { pieces, problems };
}

const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g;

// Every declaration of the CSS as [property, value], read from each block at every level of nesting,
// with its nested blocks and their selectors left out. A trailing !important is dropped.
function declarations(css) {
  const blocks = [];
  const stack = [""];
  for (const ch of bare(css)) {
    if (ch === "{") {
      const top = stack.length - 1;
      stack[top] = stack[top].slice(0, stack[top].lastIndexOf(";") + 1); // drop the selector or prelude
      stack.push("");
    } else if (ch === "}") {
      if (stack.length > 1) blocks.push(stack.pop());
      stack[stack.length - 1] += ";";
    } else {
      stack[stack.length - 1] += ch;
    }
  }
  const out = [];
  for (const block of blocks) {
    for (const part of block.split(";")) {
      const at = part.indexOf(":");
      if (at > 0) out.push([part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).replace(/\s*!\s*important\s*$/i, "").trim()]);
    }
  }
  return out;
}

// Every --lz-* name the CSS reads through var().
export function pieceTokens(css) {
  return [...new Set([...bare(css).matchAll(/var\(\s*(--lz-[a-z0-9-]+)/gi)].map((m) => m[1]))].sort();
}

const NAMED_COLORS = new Set(
  ("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue " +
    "chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey " +
    "darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray " +
    "darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen " +
    "fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki " +
    "lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen " +
    "lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime " +
    "limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue " +
    "mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive " +
    "olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum " +
    "powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue " +
    "slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke " +
    "yellow yellowgreen").split(" "),
);

// Every color written as a literal in a declaration value: hex, a color function or a named color.
// transparent, currentColor and color-mix() over var(--lz-*) are allowed; a var(--lz-*) with a fallback is listed,
// since the fallback is a neutral value the Brand never chose.
export function colorLiterals(css) {
  const found = [];
  for (const [, raw] of declarations(css)) {
    let value = raw.replace(STRING, " ");
    for (const m of value.matchAll(/var\(\s*--lz-[\w-]+\s*,[^()]*(?:\([^()]*\)[^()]*)*\)/gi)) found.push(m[0]);
    value = value.replace(/var\([^()]*\)/g, " ");
    for (const m of value.matchAll(/#[0-9a-f]{3,8}\b/gi)) found.push(m[0]);
    for (const m of value.matchAll(/(?<![\w-])(rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\(/gi)) found.push(m[0]);
    for (const m of value.matchAll(/(?<![\w-])[a-z]+(?![\w-])/gi)) if (NAMED_COLORS.has(m[0].toLowerCase())) found.push(m[0]);
  }
  return found;
}

const CSS_WIDE = /^(inherit|initial|unset|revert|revert-layer)$/i;

// Every font-family or font value that names a font instead of reading var(--lz-font-*).
export function fontNames(css) {
  const found = [];
  for (const [prop, value] of declarations(css)) {
    if (prop === "font-family") {
      if (value.replace(/var\(--lz-font-[a-z-]+\)/g, "").replace(/[\s,]/g, "") !== "" && !CSS_WIDE.test(value)) found.push(value);
    } else if (prop === "font") {
      const rest = value.replace(/var\(--lz-font-[a-z-]+\)/g, "");
      if (rest === value ? !CSS_WIDE.test(value) : /,|["']|\b(serif|sans-serif|monospace)\b/i.test(rest)) found.push(value);
    }
  }
  return found;
}

// The inline style="..." attributes of markup, as CSS blocks, so colorLiterals and fontNames can read them.
export function inlineStyles(html) {
  return [...html.matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => `[style] { ${m[1] ?? m[2]} }`).join("\n");
}
