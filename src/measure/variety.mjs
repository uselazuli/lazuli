// The variety reader: what the rule against sameness reads from a rendered page. The section sequence
// (piece:layout, top to bottom; a section with no data-layout is its default layout), the element pairs in use
// (element:form, or the element alone in its default form), the hero layout, the first family of the display
// and text roles (resolved to the rendered family by src/variety/fingerprint.mjs with the typography report),
// the cliche markers of rules/ui/variety-markers.yaml, and the frozen-look facts of the surfaces.
//
// Report: { sequence, elements, hero, fonts: { display, text } ({ declared, named } | null), markers:
// [{ id, name, at }] (in the data file's order), frozen: { surfaces, radii, oneRadius, hairline, elevation }, notes }.
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import YAML from "yaml";
import { cvd } from "./cvd.mjs";

// Sampling limit, not a rule cutoff: elements read per page (the report notes when it cuts).
const MAX_ELEMENTS = 4000;

const values = (numbers = {}) => Object.fromEntries(Object.entries(numbers).map(([k, v]) => [k, v.value]));
// Definitions (a pattern, or a measuring resolution) keep their flags; the page builds a pattern with them.
const defs = (definitions = {}) => Object.fromEntries(Object.entries(definitions).map(([k, v]) => [k, v.flags === undefined ? v.value : { value: v.value, flags: v.flags }]));

// The markers data, read on first use, not at import: { markers: [{ id, name, numbers, definitions }], numbers,
// definitions (each by marker id), frozen (numbers and definitions) }.
let data;
export function varietyData() {
  if (data) return data;
  const file = new URL("../../rules/ui/variety-markers.yaml", import.meta.url);
  let raw;
  try {
    raw = YAML.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`The variety reader needs rules/ui/variety-markers.yaml, which could not be read (${err.message}).`);
  }
  const markers = raw.markers.map((m) => ({ id: m.id, name: m.name, numbers: values(m.numbers), definitions: defs(m.definitions) }));
  data = {
    markers,
    numbers: Object.fromEntries(markers.map((m) => [m.id, m.numbers])),
    definitions: Object.fromEntries(markers.map((m) => [m.id, m.definitions])),
    frozen: { ...values(raw.frozen.numbers), ...defs(raw.frozen.definitions) },
  };
  return data;
}

let script;

const hex = ([r, g, b]) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const lch = ([r, g, b]) => {
  const { L, a, b: bb } = cvd.toLab({ r, g, b });
  return { L, c: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
};

// The violet-glow marker from the raw colors the page gave: a dark ground and a saturated violet-to-blue color
// in a glow that meets the first heading. Returns the "at" text, or null.
export function decideGlow({ ground, glows }, n = varietyData().numbers["violet-glow"]) {
  if (!ground || lch(ground).L > n.maxGroundLightness) return null;
  for (const glow of glows ?? []) {
    const hit = glow.colors.find((c) => {
      if (c[3] < n.minAlpha) return false;
      const { c: chroma, h } = lch(c);
      return chroma >= n.minChroma && h >= n.hueFrom && h <= n.hueTo;
    });
    if (hit) return `${glow.selector} in ${hex(hit)} on a ground of ${hex(ground)}`;
  }
  return null;
}

export async function measureVariety(page) {
  script ??= await fs.readFile(new URL("./in-page/variety.js", import.meta.url), "utf8");
  const { markers: kinds, numbers, definitions, frozen } = varietyData();
  const raw = await page.evaluate(`(${script})(${JSON.stringify({ n: numbers, d: definitions, frozen, maxElements: MAX_ELEMENTS })})`);
  const notes = [];
  if (raw.capped) notes.push(`Read the first ${MAX_ELEMENTS} of ${raw.total} elements.`);
  if (raw.unreadKeyframes > 0) {
    const n = raw.unreadKeyframes;
    notes.push(`The keyframes of ${n === 1 ? "1 animation are" : `${n} animations are`} in a style sheet from another origin, which the page cannot read, so same-entrance did not compare them.`);
  }
  const found = [...raw.markers];
  const glow = decideGlow(raw);
  if (glow) found.push({ id: "violet-glow", at: glow });
  const markers = kinds.filter((m) => found.some((f) => f.id === m.id)).map((m) => ({ id: m.id, name: m.name, at: found.find((f) => f.id === m.id).at }));
  return { sequence: raw.sequence, elements: raw.elements, hero: raw.hero, fonts: raw.fonts, markers, frozen: raw.frozen, notes };
}
