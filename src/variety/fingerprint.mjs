// A page's fingerprint: a short record built after rendering, compared by src/variety/distance.mjs.
//   axes      the seven look axes from ## Look (null for an axis with no value)
//   sequence  the piece:layout tokens of the page, top to bottom (the variety measurer)
//   elements  the element:form pairs in use (the variety measurer; a bare element id read as its default form)
//   fonts     the display and text families actually rendered (the typography measurer)
//   hue       the band of the Brand action hue, or "neutral" (GR10's band width and chroma floor)
//   hero      the hero layout, or null without a hero section
import { readFileSync } from "node:fs";
import YAML from "yaml";
import { AXES } from "../look/load.mjs";
import { cvd } from "../measure/cvd.mjs";
import { nameMatches } from "../measure/type.mjs";

// GR10's hue window (maxHueDeg) is the band width and its chroma floor (minChroma) the line under which a color
// is neutral, read from the rule data so the two stay one. Read on first use, not at import.
const REVIEW = new URL("../../rules/graphic/review.yaml", import.meta.url);

// The bands from a graphic review rule file: { width, minChroma, count }. Throws a plain message when the file
// or GR10 is missing, or when the band width does not divide the circle into whole bands.
export function readHueBands(file = REVIEW) {
  let rules;
  try {
    rules = YAML.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`The Brand hue band is read from GR10 in rules/graphic/review.yaml, which could not be read (${err.message}).`);
  }
  const t = (Array.isArray(rules) ? rules : []).find((r) => r?.id === "GR10")?.threshold;
  if (!Number.isFinite(t?.maxHueDeg) || !Number.isFinite(t?.minChroma)) {
    throw new Error("The Brand hue band is read from GR10 in rules/graphic/review.yaml, but that file has no GR10 with threshold maxHueDeg and minChroma.");
  }
  if (t.maxHueDeg <= 0 || 360 % t.maxHueDeg !== 0) {
    throw new Error(`GR10 maxHueDeg is ${t.maxHueDeg}, which does not divide 360 degrees into whole hue bands; the Brand hue band needs a width that does (for example 30).`);
  }
  return { width: t.maxHueDeg, minChroma: t.minChroma, count: 360 / t.maxHueDeg };
}

let bands;
const hueBands = () => (bands ??= readHueBands());
// The number of hue bands (360 over GR10's width).
export const hueBandCount = () => hueBands().count;

const rgbOf = (hex) => {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return { r: parseInt(full.slice(0, 2), 16), g: parseInt(full.slice(2, 4), 16), b: parseInt(full.slice(4, 6), 16) };
};
const lch = (hex) => {
  const { a, b } = cvd.toLab(rgbOf(hex));
  return { c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
};

// The band (0 to hueBandCount() - 1) of a color's LCH hue, or "neutral" when its chroma is under GR10's floor.
export function hueBand(hex) {
  const { width, minChroma, count } = hueBands();
  const { c, h } = lch(hex);
  return c < minChroma ? "neutral" : Math.floor(h / width) % count;
}

// The Brand hue: the band of the action color the token writer resolved (theme from resolveTheme in
// src/commands/add.mjs, --map honored). Without a resolved action color, the band of the most chromatic Brand
// color (the first of equals); "neutral" when none has a hue.
export function brandHue(brand, theme) {
  const action = theme?.light?.["--lz-action"];
  if (action) return hueBand(action);
  let best = null;
  for (const color of brand?.colors ?? []) {
    const c = lch(color.hex).c;
    if (!best || c > best.c) best = { hex: color.hex, c };
  }
  return best ? hueBand(best.hex) : "neutral";
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// The family actually rendered for a role, from the first family the variety measurer read for it
// ({ declared, named }): the fallback the typography measurer saw for that family, else the rendered family it
// matches, else the declared name (a generic family such as sans-serif stays as written).
function rendered(read, typeReport) {
  if (!read?.declared) return null;
  const fallback = (typeReport?.fallbacks ?? []).find((f) => same(f.declared, read.declared));
  if (fallback?.rendered?.length) return fallback.rendered[0];
  if (!read.named) return read.declared;
  const family = (typeReport?.families ?? []).find((f) => nameMatches(read.declared, [f.family]));
  return family?.family ?? read.declared;
}

// The element pairs with each bare element id (an element with no data-form) read as id:<its default form>, the
// first form of its manifest in kitElements (loadElements in src/components/load.mjs). An unknown id stays bare.
function pairs(read, kitElements) {
  const first = new Map((kitElements ?? []).map((e) => [e.id, e.forms?.[0]?.id ?? e.forms?.[0]]));
  return [...new Set(read.map((p) => (!p.includes(":") && first.get(p) ? `${p}:${first.get(p)}` : p)))].sort();
}

export function buildFingerprint({ look, report, typeReport, brand, theme, kitElements } = {}) {
  return {
    axes: Object.fromEntries(AXES.map((axis) => [axis, look?.axes?.[axis] ?? null])),
    sequence: [...(report?.sequence ?? [])],
    elements: pairs(report?.elements ?? [], kitElements),
    fonts: { display: rendered(report?.fonts?.display, typeReport), text: rendered(report?.fonts?.text, typeReport) },
    hue: brandHue(brand, theme),
    hero: report?.hero ?? null,
  };
}
