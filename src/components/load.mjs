import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { KIT_RULES_DIR, loadKit } from "../rules/load.mjs";
import { kitLook } from "../look/load.mjs";

export const KIT_COMPONENTS_DIR = fileURLToPath(new URL("../../components", import.meta.url));

// The text a manifest may hold in place of an effect: the variant then takes the broken rule's break_effect.
export const EFFECT_FROM_RULE = "from the rule's break_effect, unless written here";

const HYPOTHESIS_RE = /^CH\d{1,3}$/;
// The rules that grow the text (1.3 times, and a long Portuguese text): a default piece passes them, never lists them.
const LONG_TEXT_RULES = ["CR7", "CR8"];

const NOT_PIECES = ["look", "runtime", "elements", "recipes"];

// The widths check-design reads by default. An expected hint may name some of them under widths, and then it covers
// its rule only at those widths (a reading that is true only on a phone, say); with no widths it covers every width.
export const CHECK_WIDTHS = [1440, 768, 390];
// Whether the expected hints cover a finding: an entry for its rule with no widths, or with the finding's width.
export const listedHint = (hints, f) => hints.some((h) => h.rule === f.ruleId && (h.widths === undefined || h.widths.includes(f.width)));
// The hint findings the expected hints do not cover: each is a defect.
export const unlistedHints = (findings, hints) => findings.filter((f) => f.level === "hint" && !listedHint(hints, f));
// The expected hints no finding shows at a width they cover: each listing is stale.
export const unshownHints = (hints, findings) => hints.filter((h) => !findings.some((f) => f.level === "hint" && listedHint([h], f)));
// An expected hint as loaded: its rule, its reason, and its widths when it names some.
const keptHint = (h) => (h.widths === undefined ? { rule: h.rule, reason: h.reason } : { rule: h.rule, reason: h.reason, widths: [...h.widths] });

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

  if (m.script !== undefined && typeof m.script !== "boolean") errs.push(`${p} script must be true or false`);
  checkExpected(p, m.expected, unknown, "a default piece", errs);
  if (!Array.isArray(m.variants)) {
    errs.push(`${p} variants must be a list`);
    return errs;
  }
  checkVariants(p, m.variants, byId, unknown, errs);
  return errs;
}

// expected: fail stays empty, each hint names a known rule and a reason, and the holder (a default piece, a default
// element, a layout) never lists the long text rules.
function checkExpected(p, expected, unknown, holder, errs) {
  if (!isObject(expected) || !Array.isArray(expected.fail) || !Array.isArray(expected.hint)) {
    errs.push(`${p} expected needs a fail list and a hint list`);
    return;
  }
  if (expected.fail.length > 0) errs.push(`${p} expected.fail must stay empty`);
  if (!expected.hint.every((h) => isObject(h) && isText(h.rule) && isText(h.reason))) {
    errs.push(`${p} expected.hint needs a rule and a reason in each entry`);
    return;
  }
  unknown(expected.hint.map((h) => h.rule), "expected.hint");
  for (const h of expected.hint.filter((x) => x.widths !== undefined)) {
    const kit = CHECK_WIDTHS.join(", ").replace(/, (?=[^,]*$)/, " and ");
    if (!Array.isArray(h.widths)) errs.push(`${p} expected.hint ${h.rule} needs widths as a list of ${CHECK_WIDTHS.join(", ").replace(/, (?=[^,]*$)/, " or ")}`);
    else if (h.widths.length === 0) errs.push(`${p} expected.hint ${h.rule} has an empty widths list; leave widths out for a hint at every width`);
    else {
      for (const w of h.widths.filter((x) => !CHECK_WIDTHS.includes(x))) errs.push(`${p} expected.hint ${h.rule} names the width ${w} in widths; the kit checks ${kit}`);
      for (const w of new Set(h.widths.filter((x, i) => h.widths.indexOf(x) !== i))) errs.push(`${p} expected.hint ${h.rule} names the width ${w} twice in widths`);
    }
  }
  for (const id of LONG_TEXT_RULES) {
    if (expected.hint.some((h) => h.rule === id)) errs.push(`${p} expected.hint lists ${id}, but ${holder} must hold longer text`);
  }
}

// Each break variant: known rules, never a norm, no single quote where add prints it, measured_by that measures the break,
// and, on a section variant only, a ground of the look when it names one (add puts the section on it).
function checkVariants(p, variants, byId, unknown, errs, manifest = "piece.yaml") {
  const grounds = Object.keys(kitLook().axes.ground);
  for (const v of variants) {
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
      errs.push(`${p} variant ${v.id} takes the break_effect of ${v.breaks}, which holds a single quote; write an effect for the variant in ${manifest} without one`);
    }
    if (v.ground !== undefined && manifest === "element.yaml") {
      errs.push(`${p} variant ${v.id} names a ground; ground: is for section variants, and an element takes the ground of what it sits in`);
    } else if (v.ground !== undefined && !grounds.includes(v.ground)) errs.push(`${p} variant ${v.id} names ground ${v.ground}; the ground values are ${grounds.join(", ")}`);
    for (const id of v.measured_by ?? []) {
      const rule = byId.get(id);
      if (!rule) {
        unknown([id], "measured_by");
      } else if (!rule.measure || (rule.id !== v.breaks && !(rule.declared_by ?? []).includes(v.breaks))) {
        errs.push(`${p} variant ${v.id} names ${id} in measured_by, but ${id} does not measure the broken rule ${v.breaks}`);
      }
    }
  }
}

// Reads the files of each variant (variants/<id>.css, and variants/<id>.html when the markup changes).
async function readVariants(dir, folder, list, byId, isOne, what, errs) {
  const variants = [];
  for (const v of Array.isArray(list) ? list.filter((v) => isObject(v) && isText(v.id)) : []) {
    const vCss = await readOptional(join(dir, "variants", `${v.id}.css`));
    const vHtml = await readOptional(join(dir, "variants", `${v.id}.html`));
    if (vCss === null) errs.push(`${folder}: missing variants/${v.id}.css`);
    if (vHtml !== null && !isOne(vHtml)) errs.push(`${folder}: variants/${v.id}.html is not ${what}`);
    const own = isText(v.effect) && v.effect.trim() !== EFFECT_FROM_RULE;
    variants.push({
      id: v.id,
      breaks: v.breaks,
      effect: own ? v.effect.trim() : byId.get(v.breaks)?.break_effect,
      effectSource: own ? "piece" : "rule",
      check: v.check,
      measured_by: v.measured_by ?? [],
      ...(v.ground !== undefined ? { ground: v.ground } : {}),
      css: vCss,
      html: vHtml,
    });
  }
  return variants;
}

// The layouts of a section: { id, name, elements, variants, html, css, variantHtml }, the first being the default,
// made of the section's own files; every other layout has layouts/<id>.html and layouts/<id>.css. With no layouts
// list, the section has one default layout named as the section, taking every variant. A layout carries the rules
// of the section and of the elements it names; the default also carries the rules the section's variants break,
// since they are drawn on its markup, so the carry check bites on the other layouts. A listed variant must break a
// rule the layout carries. variantHtml holds the markup of each listed variant that has markup of its own: on the
// default it is variants/<variant>.html, on another layout layouts/<layout>/<variant>.html, which that layout must
// ship (the variant's CSS stays variants/<variant>.css). uses holds the element objects the layout names.
async function readLayouts(dir, folder, m, elementsById, html, css, variants, errs, byId) {
  const variantIds = Array.isArray(m?.variants) ? m.variants.filter(isObject).map((v) => v.id) : [];
  const ownHtml = new Map(variants.filter((v) => v.html !== null).map((v) => [v.id, v.html]));
  const drawnOnDefault = (ids) => Object.fromEntries(ids.filter((id) => ownHtml.has(id)).map((id) => [id, ownHtml.get(id)]));
  const own = m?.script === true;
  // script: whether the layout brings the section script, as a property that is not enumerated.
  const scripted = (layout, on) => Object.defineProperty(layout, "script", { value: on, enumerable: false });
  if (m?.layouts === undefined) return [scripted({ id: "default", name: m?.name, elements: [], variants: variantIds, html, css, variantHtml: drawnOnDefault(variantIds) }, own)];
  const p = `${folder}:`;
  if (!Array.isArray(m.layouts) || m.layouts.length === 0) {
    errs.push(`${p} layouts must list at least one layout, the default first`);
    return [];
  }
  if (!m.layouts.every((l) => isObject(l) && isText(l.id) && isText(l.name) && isTextList(l.elements) && isTextList(l.variants))) {
    errs.push(`${p} each layout needs an id, a name, an elements list and a variants list`);
    return [];
  }
  const layouts = [];
  const seen = new Set();
  const variantsById = new Map((m.variants ?? []).filter(isObject).map((v) => [v.id, v]));
  for (const [i, l] of m.layouts.entries()) {
    if (seen.has(l.id)) {
      errs.push(`${p} layouts lists ${l.id} twice`);
      continue;
    }
    seen.add(l.id);
    const carried = new Set(isTextList(m.rules) ? m.rules : []);
    for (const id of l.elements) {
      const element = elementsById.get(id);
      if (!element) errs.push(`${p} layout ${l.id} names the element ${id}, which is not a loaded element`);
      else for (const r of element.rules) carried.add(r);
    }
    if (i === 0) for (const v of variantsById.values()) carried.add(v.breaks);
    const variantHtml = i === 0 ? drawnOnDefault(l.variants) : {};
    for (const id of l.variants) {
      const v = variantsById.get(id);
      if (!v) errs.push(`${p} layout ${l.id} lists the variant ${id}, which is not a variant of ${folder}`);
      else if (!carried.has(v.breaks)) {
        errs.push(`${p} layout ${l.id} lists the variant ${id}, which breaks ${v.breaks}, a rule the layout does not carry (it is no rule of ${folder} or of the elements the layout names)`);
      } else if (i > 0 && ownHtml.has(id)) {
        const vHtml = await readOptional(join(dir, "layouts", l.id, `${id}.html`));
        if (vHtml === null) errs.push(`${p} layout ${l.id} lists the variant ${id}, which has its own markup (variants/${id}.html), so the layout needs layouts/${l.id}/${id}.html`);
        else if (!isOneSection(vHtml, folder)) errs.push(`${p} layouts/${l.id}/${id}.html is not one <section data-piece="${folder}">`);
        else variantHtml[id] = vHtml;
      }
    }
    let lHtml = html;
    let lCss = css;
    if (i > 0) {
      lHtml = await readOptional(join(dir, "layouts", `${l.id}.html`));
      lCss = await readOptional(join(dir, "layouts", `${l.id}.css`));
      if (lHtml === null) errs.push(`${p} layout ${l.id} has no layouts/${l.id}.html`);
      else if (!isOneSection(lHtml, folder)) errs.push(`${p} layouts/${l.id}.html is not one <section data-piece="${folder}">`);
      if (lCss === null) errs.push(`${p} layout ${l.id} has no layouts/${l.id}.css`);
    }
    // script: false leaves the section's script out of a layout that has nothing for it to do.
    if (l.script !== undefined && typeof l.script !== "boolean") errs.push(`${p} layout ${l.id} script must be true or false`);
    else if (l.script !== undefined && !own) errs.push(`${p} layout ${l.id} says script: ${l.script}, but ${folder} has no script to leave out`);
    const layout = { id: l.id, name: l.name, elements: l.elements, variants: l.variants, html: lHtml, css: lCss, variantHtml };
    scripted(layout, own && l.script !== false);
    // expected: a layout other than the default may list the hints its own anatomy shows, each with a reason, as a
    // section does; the default keeps the section's expected.
    if (l.expected !== undefined) {
      const lp = `${p} layout ${l.id}`;
      if (i === 0) errs.push(`${lp} is the default, which keeps the section's expected`);
      else {
        const before = errs.length;
        checkExpected(lp, l.expected, (ids, field) => {
          for (const id of ids) if (!byId.has(id)) errs.push(`${lp} unknown rule ${id} in ${field}`);
        }, "a layout", errs);
        // a norm is never broken, so a layout never lists one as a hint either.
        if (errs.length === before && Array.isArray(l.expected.hint)) {
          for (const h of l.expected.hint) if (byId.get(h.rule)?.origin === "norm") errs.push(`${lp} expected.hint lists ${h.rule}, a norm; a layout never lists a norm`);
        }
        if (errs.length === before) layout.expected = { fail: [], hint: l.expected.hint.map(keptHint) };
      }
    }
    // uses: the loaded elements the layout names, in order, as a property that is not enumerated.
    Object.defineProperty(layout, "uses", { value: l.elements.map((id) => elementsById.get(id)).filter(Boolean), enumerable: false });
    layouts.push(layout);
  }
  return layouts;
}

// Reads every piece folder under dir. A piece with a problem is left out and its problems are listed. The elements
// a layout may name are those given, else those loaded from dir/elements.
export async function loadPieces({ dir = KIT_COMPONENTS_DIR, rules, elements } = {}) {
  const kitRules = rules ?? (await loadKit({ dirs: [KIT_RULES_DIR] })).rules;
  const byId = new Map(kitRules.map((r) => [r.id, r]));
  const elementsById = new Map((elements ?? (await loadElements({ dir: join(dir, "elements"), rules: kitRules })).elements).map((e) => [e.id, e]));
  const pieces = [];
  const problems = [];
  // look/ holds the look data, runtime/ the motion runtime and elements/ the elements (loadElements), not pieces.
  const folders = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && !NOT_PIECES.includes(e.name)).map((e) => e.name).sort();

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
    // The section's behavior, when it needs one (script: true in the manifest): it comes with every layout that does not
    // say script: false.
    const js = await readOptional(join(pieceDir, `${folder}.js`));
    if (js !== null && m?.script !== true) errs.push(`${folder}: there is a ${folder}.js, so script must be true`);
    if (m?.script === true && js === null) errs.push(`${folder}: script is true, but there is no ${folder}.js`);
    if (html === null) errs.push(`${folder}: missing ${folder}.html`);
    else if (!isOneSection(html, folder)) errs.push(`${folder}: ${folder}.html is not one <section data-piece="${folder}">`);
    if (css === null) errs.push(`${folder}: missing ${folder}.css`);

    const variants = await readVariants(pieceDir, folder, m?.variants, byId, (h) => isOneSection(h, folder), `one <section data-piece="${folder}">`, errs);
    const layouts = await readLayouts(pieceDir, folder, m, elementsById, html, css, variants, errs, byId);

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
      expected: { fail: [], hint: m.expected.hint.map(keptHint) },
      variants,
      layouts,
      dir: pieceDir,
      html,
      css,
      js,
      script: m.script === true,
    });
  }
  return { pieces, problems };
}

// --- Elements ------------------------------------------------------------------------------------------

// The element families, in the order of the catalog: each element names one in its manifest field family.
export const FAMILIES = ["actions", "inputs", "selection", "display", "feedback", "overlays", "navigation", "data", "media", "kinetic-text", "surfaces", "ai"];
const SIZES = ["s", "m", "l"];
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
// A transition or an animation in a declaration, or keyframes.
const MOVES = /(?:^|[\s{;])(?:-[a-z]+-)?(?:transition|animation)(?:-[a-z-]+)?\s*:|@(?:-[a-z]+-)?keyframes/i;
const REDUCED = /@media[^{]*prefers-reduced-motion/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// One root element carrying data-element="<id>" (single or double quotes) and nothing around it (comments allowed).
export function isOneRoot(html, id) {
  const text = html.replace(/<!--[\s\S]*?-->/g, "").trim();
  const open = text.match(/^<([a-z][a-z0-9-]*)\b[^>]*>/i);
  if (!open || !new RegExp(`\\sdata-element=(["'])${escapeRe(id)}\\1`).test(open[0])) return false;
  const tag = open[1].toLowerCase();
  if (VOID.has(tag) || /\/>$/.test(open[0])) return text === open[0];
  if (!new RegExp(`</${tag}\\s*>$`, "i").test(text)) return false;
  let depth = 0;
  for (const m of text.matchAll(new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi"))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0 && m.index + m[0].length !== text.length) return false;
  }
  return depth === 0;
}

function checkElement(folder, m, byId) {
  const errs = [];
  const p = `${folder}:`;
  if (!isObject(m)) return [`${p} element.yaml must be a mapping`];
  if (m.kind !== "element") errs.push(`${p} kind must be element`);
  if (m.id !== folder) errs.push(`${p} id must equal the folder name ${folder}`);
  if (!isText(m.name)) errs.push(`${p} name must be a non-empty string`);
  if (!FAMILIES.includes(m.family)) errs.push(`${p} unknown family ${m.family}; the families are ${FAMILIES.join(", ")}`);
  if (m.effect !== undefined || m.hypothesis !== undefined) errs.push(`${p} an element names no effect and no hypothesis; those belong to sections`);
  for (const key of ["rules", "tokens", "slots", "states"]) if (!isTextList(m[key])) errs.push(`${p} ${key} must be a list of names`);
  if (!isTextList(m.forms) || m.forms.length === 0) errs.push(`${p} forms must list at least one form name, the default first`);
  else if (new Set(m.forms).size !== m.forms.length) errs.push(`${p} forms lists a form twice`);
  if (!isTextList(m.sizes) || m.sizes.some((s) => !SIZES.includes(s)) || (m.sizes.length > 0 && !m.sizes.includes("m"))) {
    errs.push(`${p} sizes holds only s, m and l, with m among them`);
  }
  for (const key of ["script", "motion"]) if (typeof m[key] !== "boolean") errs.push(`${p} ${key} must be true or false`);
  // A form that needs no script (a table that only shows): add writes neither the script nor the runtime for it.
  const still = m["no-script-forms"];
  if (still !== undefined) {
    if (!isTextList(still)) errs.push(`${p} no-script-forms must be a list of form names`);
    else if (m.script !== true) errs.push(`${p} no-script-forms names forms with no script, so script must be true`);
    else for (const f of still) if (!isTextList(m.forms) || !m.forms.includes(f)) errs.push(`${p} no-script-forms names ${f}, which is not one of its forms`);
  }
  const unknown = (ids, field) => {
    for (const id of ids) if (!byId.has(id)) errs.push(`${p} unknown rule ${id} in ${field}`);
  };
  if (isTextList(m.rules)) unknown(m.rules, "rules");
  if (m.uses !== undefined && !isTextList(m.uses)) errs.push(`${p} uses must be a list of element ids`);
  checkExpected(p, m.expected, unknown, "a default element", errs);
  const variants = m.variants ?? [];
  if (!Array.isArray(variants)) errs.push(`${p} variants must be a list`);
  else checkVariants(p, variants, byId, unknown, errs, "element.yaml");
  return errs;
}

// Reads every element folder under dir (components/elements). An element with a problem is left out and its
// problems are listed. A missing folder holds no element.
export async function loadElements({ dir = join(KIT_COMPONENTS_DIR, "elements"), rules } = {}) {
  const kitRules = rules ?? (await loadKit({ dirs: [KIT_RULES_DIR] })).rules;
  const byId = new Map(kitRules.map((r) => [r.id, r]));
  const elements = [];
  const problems = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err?.code === "ENOENT") return { elements, problems };
    throw err;
  }
  for (const folder of entries.filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    const elDir = join(dir, folder);
    const text = await readOptional(join(elDir, "element.yaml"));
    if (text === null) {
      problems.push(`${folder}: missing element.yaml`);
      continue;
    }
    let m;
    try {
      m = YAML.parse(text);
    } catch (err) {
      problems.push(`${folder}: element.yaml is not valid YAML (${err.message})`);
      continue;
    }
    const errs = checkElement(folder, m, byId);
    const what = `one root with data-element="${folder}"`;
    const html = await readOptional(join(elDir, `${folder}.html`));
    const css = await readOptional(join(elDir, `${folder}.css`));
    const js = await readOptional(join(elDir, `${folder}.js`));
    if (html === null) errs.push(`${folder}: missing ${folder}.html`);
    else if (!isOneRoot(html, folder)) errs.push(`${folder}: ${folder}.html is not ${what}`);
    if (css === null) errs.push(`${folder}: missing ${folder}.css`);

    // A form is a [data-form="<form>"] hook in the CSS, or its own markup in forms/<form>.html, or both.
    const forms = [];
    for (const form of isTextList(m?.forms) ? m.forms : []) {
      const fHtml = await readOptional(join(elDir, "forms", `${form}.html`));
      if (fHtml !== null && !isOneRoot(fHtml, folder)) errs.push(`${folder}: forms/${form}.html is not ${what}`);
      const hook = new RegExp(`\\[\\s*data-form\\s*=\\s*(["']?)${escapeRe(form)}\\1\\s*\\]`);
      if (fHtml === null && css !== null && !hook.test(bare(css))) {
        errs.push(`${folder}: form ${form} has no [data-form="${form}"] hook in ${folder}.css and no forms/${form}.html`);
      }
      forms.push({ id: form, html: fHtml });
    }

    if (css !== null && typeof m?.motion === "boolean") {
      const moves = MOVES.test(bare(css));
      if (moves && !m.motion) errs.push(`${folder}: ${folder}.css has a transition or animation, so motion must be true`);
      if (moves && m.motion && !REDUCED.test(bare(css))) {
        errs.push(`${folder}: motion is true and ${folder}.css has a transition or animation, but no prefers-reduced-motion block`);
      }
    }
    if (m?.script === true && js === null) errs.push(`${folder}: script is true, but there is no ${folder}.js`);
    if (m?.script === false && js !== null) errs.push(`${folder}: there is a ${folder}.js, so script must be true`);

    const variants = await readVariants(elDir, folder, m?.variants, byId, (h) => isOneRoot(h, folder), what, errs);
    if (errs.length > 0) {
      problems.push(...errs);
      continue;
    }
    elements.push({
      kind: "element",
      id: m.id,
      name: m.name,
      family: m.family,
      rules: m.rules,
      tokens: m.tokens,
      slots: m.slots,
      forms,
      ...(m["no-script-forms"] ? { noScriptForms: m["no-script-forms"] } : {}),
      sizes: m.sizes,
      states: m.states,
      script: m.script,
      motion: m.motion,
      uses: m.uses ?? [],
      expected: { fail: [], hint: m.expected.hint.map(keptHint) },
      variants,
      dir: elDir,
      html,
      css,
      js,
    });
  }
  return resolveUses(elements, problems);
}

// An element may use other elements of the same folder (a field holds a field-message): their CSS and script come
// with it wherever it is placed. A used element must be loaded, must not be the element itself, and must use nothing
// itself (one level, so the order is plain). An element whose uses fail is left out with its problem. Each element
// gets deps, the used elements in the listed order, as a property that is not enumerated.
function resolveUses(loaded, problems) {
  const byId = new Map(loaded.map((e) => [e.id, e]));
  const elements = [];
  for (const e of loaded) {
    const errs = [];
    for (const id of e.uses) {
      const dep = byId.get(id);
      if (id === e.id) errs.push(`${e.id}: uses itself`);
      else if (!dep) errs.push(`${e.id}: uses ${id}, which is no element in this folder`);
      else if (dep.uses.length > 0) errs.push(`${e.id}: uses ${id}, which uses ${dep.uses.join(", ")} itself; an element used by another uses none`);
    }
    if (errs.length > 0) {
      problems.push(...errs);
      continue;
    }
    Object.defineProperty(e, "deps", { value: e.uses.map((id) => byId.get(id)), enumerable: false });
    elements.push(e);
  }
  return { elements, problems };
}

// The elements in order with the elements each one uses placed before it, each once.
export function withDeps(elements) {
  const out = [];
  for (const e of elements) for (const x of [...(e.deps ?? []), e]) if (!out.includes(x)) out.push(x);
  return out;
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

const RADIUS = /^border(?:-[a-z]+)*-radius$/;
const SHADOW = new Set(["box-shadow", "text-shadow"]);
const FILTER = new Set(["filter", "backdrop-filter"]);
const DURATION = new Set(["transition", "transition-duration", "transition-delay", "animation", "animation-duration", "animation-delay"]);
const DROP_SHADOW = /drop-shadow\([^()]*(?:\([^()]*\)[^()]*)*\)/gi;
// The round part of clip-path: inset(<offsets> round <radius>), up to the closing parenthesis of inset().
const INSET = /inset\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/gi;
const VENDOR = /^-(?:webkit|moz|ms|o)-/;

// A value that holds anything but 0, var(--lz-*) with no fallback, keywords and unitless numbers (a calc() over
// tokens): a length, a percentage or a time other than 0, another custom property, or a token fallback.
function isRaw(value) {
  const rest = value.replace(STRING, " ").replace(/var\(\s*--lz-[\w-]+\s*\)/gi, " ");
  if (/var\(/i.test(rest)) return true;
  return [...rest.matchAll(/(?<![\w#.-])-?(\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?([a-z%]+)/gi)].some((m) => parseFloat(m[1]) !== 0);
}

// A radius may also be 50%, for a true circle, as a term of its own: inside calc() or any other
// function it is a raw length like the rest.
function isRawRadius(value) {
  let depth = 0;
  return isRaw(value.replace(/[()]|(?<![\w.-])50%/g, (m) => (m === "(" ? (depth++, m) : m === ")" ? (depth--, m) : depth > 0 ? m : " ")));
}

// The raw radii, shadows and durations of the CSS: each declaration value that sets one with a literal
// instead of the look tokens. A drop-shadow() in a filter is listed on its own.
export function rawLiterals(css) {
  const found = { radius: [], shadow: [], duration: [] };
  for (const [name, value] of declarations(css)) {
    const prop = name.replace(VENDOR, "");
    if (RADIUS.test(prop) && isRawRadius(value)) found.radius.push(value);
    else if (SHADOW.has(prop) && isRaw(value)) found.shadow.push(value);
    else if (FILTER.has(prop)) {
      for (const m of value.matchAll(DROP_SHADOW)) if (isRaw(m[0])) found.shadow.push(m[0]);
    } else if (prop === "clip-path") {
      for (const m of value.matchAll(INSET)) {
        const round = m[1].split(/\bround\b/i)[1];
        if (round !== undefined && isRawRadius(round)) found.radius.push(round.trim());
      }
    } else if (DURATION.has(prop) && isRaw(value)) found.duration.push(value);
  }
  return found;
}

// The --lz-* look tokens the CSS sets itself. Element and layout CSS only reads them, so the look comes from the axes.
export function lookTokenDeclarations(css) {
  return declarations(css).map(([prop]) => prop).filter((prop) => prop.startsWith("--lz-"));
}
