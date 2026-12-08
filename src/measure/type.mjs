import fs from "node:fs/promises";
import { cdpSession } from "../browser.mjs";

// Sampling limits, not rule cutoffs. The report notes when one of them limits the result.
// Wait for webfonts at most this long (the same cap value as the v0.1 animation wait).
export const FONT_WAIT_MS = 3000;
// How many text elements have their rendered fonts read through the DevTools protocol.
const MAX_FONT_ELEMENTS = 1500;
// DevTools calls in flight at once.
const CDP_BATCH = 50;
// Fallback entries kept in the report (deduplicated by declared family and rendered families).
const MAX_FALLBACKS = 20;
const STASH_KEY = "__lazuliTypeEls";

let script;

// Chrome reports the font's own name ("Raleway Thin", "Satoshi Medium", "Geist Mono" for geistMono).
// A rendered name matches a declared one when, ignoring case and punctuation, it is the same or
// the declared name plus style words only. Another family that shares a prefix ("Noto Sans Mono"
// for "Noto Sans", "Segoe UI Emoji" for "Segoe UI") is not a match.
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const STYLE_ONLY = /^(?:thin|hairline|extralight|ultralight|light|regular|book|roman|normal|medium|semibold|demibold|bold|extrabold|ultrabold|heavy|black|italic|oblique|variable|vf)+$/;
const extendsName = (base, name) => {
  const b = squash(base);
  const n = squash(name);
  if (b === "" || !n.startsWith(b)) return false;
  const rest = n.slice(b.length);
  return rest === "" || STYLE_ONLY.test(rest);
};
export const nameMatches = (declared, rendered) => rendered.some((r) => extendsName(declared, r));

// Groups rendered family names (name -> glyph count): a name joins the longest declared family it
// extends with style words, else the shortest other rendered name it extends. Shown by its shortest name.
export function groupFamilies(glyphs, declaredNames = []) {
  const names = [...glyphs.keys()];
  const roots = declaredNames.filter((d) => squash(d) !== "");
  const keyOf = (name) => {
    const declared = roots.filter((d) => extendsName(d, name)).sort((a, b) => squash(b).length - squash(a).length)[0];
    if (declared) return squash(declared);
    const shorter = names.filter((n) => n !== name && extendsName(n, name)).sort((a, b) => a.length - b.length)[0];
    return shorter ? squash(shorter) : squash(name);
  };
  const grouped = new Map();
  for (const [name, count] of glyphs) {
    const key = keyOf(name);
    const g = grouped.get(key) ?? { family: name, glyphs: 0 };
    if (name.length < g.family.length) g.family = name;
    g.glyphs += count;
    grouped.set(key, g);
  }
  return [...grouped.values()].sort((a, b) => b.glyphs - a.glyphs);
}

// A family counts as one of the page's families when some element asks for it first, or when it paints
// more than half of the glyphs of some element (that element's face, such as the system font behind a
// generic family or a fallback for a webfont that failed). A family that only ever paints the minority of
// an element's glyphs (an arrow, a check mark, an accent the main font lacks) is a per-glyph fallback.
// The half is the definition of "most of the glyphs", not a rule cutoff.
const MOST_OF_AN_ELEMENT = 0.5;
export function countedFamilies(perElement, declaredNames = []) {
  const all = new Map();
  const faces = new Set();
  for (const list of perElement) {
    if (!list || list.length === 0) continue;
    const total = list.reduce((s, f) => s + (f.glyphCount ?? 0), 0);
    for (const f of list) {
      all.set(f.familyName, (all.get(f.familyName) ?? 0) + (f.glyphCount ?? 0));
      if (total > 0 && (f.glyphCount ?? 0) / total > MOST_OF_AN_ELEMENT) faces.add(f.familyName);
    }
  }
  const glyphs = new Map();
  const ignored = [];
  for (const [name, count] of all) {
    if (faces.has(name) || declaredNames.some((d) => extendsName(d, name))) glyphs.set(name, count);
    else ignored.push({ family: name, glyphs: count });
  }
  ignored.sort((a, b) => b.glyphs - a.glyphs || a.family.localeCompare(b.family));
  return { glyphs, ignored };
}

async function renderedFonts(page, count) {
  const client = await cdpSession(page);
  const perElement = new Array(count).fill(null);
  try {
    await client.send("DOM.enable");
    await client.send("CSS.enable");
    await client.send("DOM.getDocument", { depth: 0 });
    const { result } = await client.send("Runtime.evaluate", { expression: `globalThis.${STASH_KEY}` });
    if (!result.objectId) return perElement;
    const { result: props } = await client.send("Runtime.getProperties", { objectId: result.objectId, ownProperties: true });
    const handles = props
      .filter((p) => /^\d+$/.test(p.name) && p.value?.objectId)
      .map((p) => ({ index: Number(p.name), objectId: p.value.objectId }));
    for (let i = 0; i < handles.length; i += CDP_BATCH) {
      await Promise.all(
        handles.slice(i, i + CDP_BATCH).map(async ({ index, objectId }) => {
          try {
            const { nodeId } = await client.send("DOM.requestNode", { objectId });
            const { fonts } = await client.send("CSS.getPlatformFontsForNode", { nodeId });
            perElement[index] = fonts ?? [];
          } catch {
            perElement[index] = null; // a node that went away between the two calls
          }
        }),
      );
    }
    return perElement;
  } finally {
    await page.evaluate((key) => { delete globalThis[key]; }, STASH_KEY).catch(() => {});
    await client.detach().catch(() => {});
  }
}

// Rendered fonts, line length, size, line height, scale and heading shape of a page.
export async function measureType(page, ctx) {
  script ??= await fs.readFile(new URL("./in-page/type.js", import.meta.url), "utf8");
  const notes = [];

  const settled = await page.evaluate(
    (cap) =>
      Promise.race([
        document.fonts.ready.then(() => true),
        new Promise((resolve) => setTimeout(() => resolve(false), cap)),
      ]),
    FONT_WAIT_MS,
  );
  if (!settled) notes.push("Fonts were still loading after 3 s; measured what was rendered.");

  const opts = { maxFontElements: MAX_FONT_ELEMENTS, stashKey: STASH_KEY };
  const parts = await page.evaluate(`(${script})(${JSON.stringify(opts)})`);
  if (parts.totalTextElements > MAX_FONT_ELEMENTS) {
    notes.push(`Rendered fonts were read for the first ${MAX_FONT_ELEMENTS} of ${parts.totalTextElements} text elements.`);
  }

  const fonts = await renderedFonts(page, parts.targetMeta.length);

  const fallbacks = new Map();
  parts.targetMeta.forEach((meta, i) => {
    const list = fonts[i];
    if (!list || list.length === 0) return;
    const rendered = [...list].sort((a, b) => (b.glyphCount ?? 0) - (a.glyphCount ?? 0)).map((f) => f.familyName);
    // A declared @font-face family that loaded is rendered under whatever name its file carries.
    if (meta.named && meta.webfont !== "loaded" && !nameMatches(meta.declared, rendered)) {
      const key = `${meta.declared}|${rendered.join("|")}`;
      if (!fallbacks.has(key)) fallbacks.set(key, { selector: meta.selector, declared: meta.declared, rendered });
    }
  });

  const kept = [...fallbacks.values()].slice(0, MAX_FALLBACKS);
  if (fallbacks.size > MAX_FALLBACKS) notes.push(`Showing ${MAX_FALLBACKS} of ${fallbacks.size} distinct fallbacks.`);
  const declared = parts.targetMeta.filter((m) => m.named).map((m) => m.declared);
  const { glyphs, ignored } = countedFamilies(fonts, declared);
  if (ignored.length > 0) {
    const list = ignored.map((f) => `${f.family} (${f.glyphs} ${f.glyphs === 1 ? "glyph" : "glyphs"})`).join(", ");
    notes.push(`Not counted as font families, because no element asks for them first and they paint less than half of the glyphs of every element they appear in: ${list}.`);
  }
  const families = groupFamilies(glyphs, declared);
  return {
    families,
    fallbacks: kept,
    blocks: parts.blocks,
    body: parts.body,
    scale: parts.scale,
    headings: parts.headings,
    notes,
  };
}
