import { makeFinding } from "../finding.mjs";
import { cvd } from "../../measure/cvd.mjs";

const clip = (s, n = 40) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
const hasNumbers = (t, keys) => t && typeof t === "object" && keys.every((k) => Number.isFinite(t[k]));

const hslOf = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const M = Math.max(r, g, b), n = Math.min(r, g, b), l = (M + n) / 2;
  if (M === n) return { h: 0, s: 0, l: l * 100 };
  const d = M - n;
  const s = l > 0.5 ? d / (2 - M - n) : d / (M + n);
  let h = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
};

// ES5 is about yellow text marked or worded as a warning (row.warning, from the threshold's roles and marks).
// The band comes from the rule's threshold (hypothesis H21). Unmarked yellow text is left to RV2.
// A filter takes the rule and gives a row predicate, or null when its keys are missing.
const yellowText = (rule) => {
  const t = rule.threshold;
  if (!hasNumbers(t, ["minHue", "maxHue", "minSaturation"])) return null;
  return (row) => {
    if (!/^#[0-9a-f]{6}$/i.test(row.fg ?? "")) return false;
    const { h, s } = hslOf(row.fg);
    return row.warning === true && h >= t.minHue && h <= t.maxHue && s > t.minSaturation;
  };
};
const ROW_FILTERS = { ES5: yellowText };

function contrast(rule, m) {
  if (!m.color) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["normal", "large"])) return null;
  const makeFilter = ROW_FILTERS[rule.id];
  const filter = makeFilter ? makeFilter(rule) : undefined;
  if (makeFilter && !filter) return null;
  const rows = (m.color.contrast ?? []).filter(filter ?? (() => true));
  // Only fails and a few passes are listed, so "no matching row" is a skip, never a pass.
  if (filter && rows.length === 0) return null;
  const bad = rows.filter((r) => r.ratio < (r.size === "large" ? t.large : t.normal));
  if (bad.length === 0) return makeFinding(rule, m.width, "pass", "Text contrast meets the minimum.");
  const evidence = bad
    .slice(0, 5)
    .flatMap((r) => [
      `"${clip(r.text)}" ${r.fg} on ${r.bg}: ${r.ratio}:1 (${r.size} text needs ${t[r.size]}:1)`,
      ...(r.hidden === true
        ? [`"${clip(r.text)}" is hidden from assistive technology (aria-hidden). WCAG 1.4.3 exempts text that is pure decoration; if it is, record that as a decision. The fail stays.`]
        : []),
    ]);
  return makeFinding(
    rule,
    m.width,
    "fail",
    `${bad.length} text element${bad.length === 1 ? "" : "s"} below the contrast minimum (WCAG 2.2).`,
    evidence,
  );
}

function area(rule, m) {
  if (!m.color) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["minSaturation", "minLightness", "maxLightness", "maxPct"])) return null;
  const big = (m.color.area ?? []).filter(
    (a) => a.s > t.minSaturation && a.l >= t.minLightness && a.l <= t.maxLightness && a.pct > t.maxPct,
  );
  if (big.length === 0) {
    return makeFinding(rule, m.width, "pass", "No saturated color takes a very large share of the first view.");
  }
  const evidence = big.map((a) => `${a.hex} covers ${a.pct}% of the first view`);
  return makeFinding(rule, m.width, "hint", `A saturated color covers more than ${t.maxPct}% of the first view.`, evidence);
}

function textChroma(rule, m) {
  if (!m.color) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["maxChromaticPct"])) return null;
  const tc = m.color.textChroma ?? { chromaticPct: 0, longColoredBlocks: 0 };
  const over = tc.chromaticPct > t.maxChromaticPct || tc.longColoredBlocks > 0;
  if (!over) return makeFinding(rule, m.width, "pass", "Text is mostly neutral.");
  const evidence = [`${tc.chromaticPct}% of text elements are in a chromatic color`];
  if (tc.longColoredBlocks > 0) {
    evidence.push(`${tc.longColoredBlocks} colored text block(s) longer than 80 characters`);
  }
  return makeFinding(rule, m.width, "hint", "Much of the text is in a chromatic color.", evidence);
}

const rgbOf = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
// The unrounded fraction of the view an area entry covers (pct, in percent and rounded, for older readings).
const shareOf = (a) => (Number.isFinite(a.share) ? a.share : a.pct / 100);

// GR10: a Brand color is present when the first-view area entries within maxDeltaE of it (Delta E 1976, the
// chart measurer's conversion) cover at least minShare of the view, on the unrounded shares. Silent without
// Brand colors or area entries; the measurer notes the missing lines. The hint only gains a line per token when
// the view holds the token's hue at another lightness or chroma (maxHueDeg, minChroma; LCH hue and chroma from
// the Lab the kit already computes, CSS Color 4 section 19); it never turns a hint into a pass.
const lch = (rgb) => {
  const { a, b } = cvd.toLab(rgb);
  return { h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, c: Math.hypot(a, b) };
};
const hueGap = (h1, h2) => {
  const d = Math.abs(h1 - h2);
  return Math.min(d, 360 - d);
};

function brand(rule, m) {
  const t = rule.threshold;
  if (!m.color || !hasNumbers(t, ["maxDeltaE", "minShare"])) return null;
  const tokens = m.color.brand ?? [];
  const area = (m.color.area ?? []).filter((a) => /^#[0-9a-f]{6}$/i.test(a.hex ?? ""));
  if (tokens.length === 0 || area.length === 0) return null;
  const rows = tokens.map((tok) => {
    const rgb = rgbOf(tok.hex);
    let covered = 0;
    let nearest = null;
    for (const a of area) {
      const d = cvd.deltaE(rgb, rgbOf(a.hex));
      if (d <= t.maxDeltaE) covered += shareOf(a);
      if (!nearest || d < nearest.d) nearest = { hex: a.hex, d, pct: a.pct };
    }
    return { tok, rgb, covered, nearest };
  });
  const label = (tok) => (tok.name ? `${tok.name} ${tok.hex}` : tok.hex);
  const hueLine = (r) => {
    if (!hasNumbers(t, ["maxHueDeg", "minChroma"])) return "";
    const tok = lch(r.rgb);
    if (tok.c < t.minChroma) return "";
    let sum = 0;
    let largest = null;
    for (const a of area) {
      const rgb = rgbOf(a.hex);
      const e = lch(rgb);
      if (e.c < t.minChroma || cvd.deltaE(r.rgb, rgb) <= t.maxDeltaE) continue;
      const gap = hueGap(tok.h, e.h);
      if (gap > t.maxHueDeg) continue;
      sum += shareOf(a);
      if (!largest || shareOf(a) > largest.share) largest = { hex: a.hex, share: shareOf(a), gap };
    }
    if (!largest || sum < t.minShare) return "";
    return `; the first view has ${round1(sum * 100)}% in its hue at another lightness or chroma (largest ${largest.hex} at ${round1(largest.share * 100)}%, hue ${Math.round(largest.gap)} degrees off)`;
  };
  const present = rows.filter((r) => r.covered >= t.minShare).sort((a, b) => b.covered - a.covered);
  if (present.length > 0) {
    return makeFinding(rule, m.width, "pass", `${label(present[0].tok)} covers ${round1(present[0].covered * 100)}% of the first view.`);
  }
  return makeFinding(
    rule,
    m.width,
    "hint",
    "None of the Brand colors is in the first view.",
    rows.map((r) => `${label(r.tok)}: nearest ${r.nearest.hex} at Delta E ${round1(r.nearest.d)}, ${round1(r.nearest.pct)}% of the first view, covered ${round2(r.covered * 100)}% within Delta E ${t.maxDeltaE}${hueLine(r)}`),
  );
}

export const colorEvaluators = {
  "color.brand": brand,
  "color.contrast": contrast,
  "color.area": area,
  "color.text-chroma": textChroma,
};
