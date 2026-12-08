import { makeFinding } from "../finding.mjs";

const clip = (s, n = 40) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
const hasNumbers = (t, keys) => t && typeof t === "object" && keys.every((k) => Number.isFinite(t[k]));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// The full-line average when the measurer gives it (the last line of a paragraph does not measure the column), else
// the average over every line.
const perLine = (b) => (Number.isFinite(b.charsPerFullLine) ? b.charsPerFullLine : b.charsPerLine);
const blockLabel = (b) => `${b.selector}: ${perLine(b)} characters per ${Number.isFinite(b.charsPerFullLine) ? "full line" : "line"} over ${b.lines} lines`;

function families(rule, m) {
  if (!m.type) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["maxFamilies"])) return null;
  const list = m.type.families ?? [];
  if (list.length === 0) return null;
  if (list.length <= t.maxFamilies) {
    return makeFinding(rule, m.width, "pass", `${plural(list.length, "font family", "font families")} rendered, within the limit of ${t.maxFamilies}.`);
  }
  const evidence = list.slice(0, 8).map((f) => `${f.family}: ${f.glyphs} glyphs`);
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(list.length, "font family", "font families")} rendered, above the limit of ${t.maxFamilies}.`,
    evidence,
  );
}

function fallback(rule, m) {
  if (!m.type) return null;
  const list = m.type.fallbacks ?? [];
  if (list.length === 0) return makeFinding(rule, m.width, "pass", "Every named first font family was rendered.");
  const evidence = list.slice(0, 5).map((f) => `${f.selector} asks for ${f.declared} and rendered ${f.rendered.join(", ")}`);
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(list.length, "text style")} rendered in a fallback instead of the declared first font family.`,
    evidence,
  );
}

function lineLength(rule, m) {
  if (!m.type) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["minChars", "maxChars", "minLines"])) return null;
  // A block with fewer characters in all than minLines full lines at minChars is a caption, not running
  // text: the cutoff is derived from the two rule values, not a third number.
  const captionChars = t.minLines * t.minChars;
  const total = (b) => (Number.isFinite(b.chars) ? b.chars : Number.isFinite(b.charsPerLine * b.lines) ? b.charsPerLine * b.lines : Infinity);
  // A block with no full line (every line ends at a forced break or ends the block, as a verse or an address) has no
  // line that measures the column, and is not judged.
  const tall = (m.type.blocks ?? []).filter((b) => b.lines >= t.minLines && b.fullLines !== 0);
  const long = tall.filter((b) => total(b) >= captionChars);
  const skipped = long.length < tall.length ? `; blocks under ${captionChars} characters in all were read as captions and not judged` : "";
  if (long.length === 0) return null;
  // Short lines are not the type's fault when a line as wide as the page's reading column could not hold the
  // minimum at this block's size (its own measured character width). The column is the widest any running-text block
  // is given once the page's side gutters are off (the measurer's columnPx), never wider than the viewport; a report
  // without it reads the whole viewport.
  const widths = long.map((b) => b.columnPx).filter((w) => Number.isFinite(w) && w > 0);
  const given = widths.length > 0 ? Math.max(...widths) : m.width;
  const column = Number.isFinite(m.width) && Number.isFinite(given) ? Math.min(given, m.width) : given;
  const roomy = (b) => !(Number.isFinite(b.charAdvancePx) && b.charAdvancePx > 0 && Number.isFinite(column) && column / b.charAdvancePx < t.minChars);
  const bad = long.filter((b) => (perLine(b) < t.minChars && roomy(b)) || perLine(b) > t.maxChars);
  const judged = long.filter((b) => perLine(b) > t.maxChars || roomy(b));
  if (judged.length === 0) return null;
  if (bad.length === 0) {
    return makeFinding(rule, m.width, "pass", `Line length is between ${t.minChars} and ${t.maxChars} characters in every block of ${t.minLines} lines or more${skipped}.`);
  }
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(bad.length, "text block")} with lines outside ${t.minChars} to ${t.maxChars} characters.`,
    bad.slice(0, 5).map(blockLabel),
  );
}

function bodySize(rule, m) {
  if (!m.type?.body) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["minPx", "maxPx"])) return null;
  const px = m.type.body.sizePx;
  if (px >= t.minPx && px <= t.maxPx) {
    return makeFinding(rule, m.width, "pass", `Body text is ${px} px, within ${t.minPx} to ${t.maxPx} px.`);
  }
  return makeFinding(rule, m.width, "hint", `Body text is ${px} px, outside ${t.minPx} to ${t.maxPx} px.`, [
    `${m.type.body.selector}: ${px} px`,
  ]);
}

function lineHeight(rule, m) {
  if (!m.type) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["minRatio", "maxRatio"])) return null;
  const multi = (m.type.blocks ?? []).filter((b) => b.lines >= 2);
  if (multi.length === 0) return null;
  // Display type (WCAG large scale) is judged for the upper bound only: large headings need less.
  const bad = multi.filter((b) => (b.large !== true && b.lineHeightRatio < t.minRatio) || b.lineHeightRatio > t.maxRatio);
  if (bad.length === 0) {
    const display = multi.filter((b) => b.large === true).length;
    const tail = display > 0 ? `; ${plural(display, "display block")} (large scale) ${display === 1 ? "was" : "were"} checked for the upper bound only` : "";
    return makeFinding(rule, m.width, "pass", `Line height is between ${t.minRatio} and ${t.maxRatio} times the font size in every multi-line block${tail}.`);
  }
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(bad.length, "text block")} with a line height outside ${t.minRatio} to ${t.maxRatio} times the font size.`,
    bad.slice(0, 5).map((b) => `${b.selector}: ${b.lineHeightRatio} at ${b.sizePx} px`),
  );
}

function scale(rule, m) {
  if (!m.type) return null;
  const t = rule.threshold;
  if (!hasNumbers(t, ["minStepRatio"])) return null;
  const { sizesPx = [], ratios = [] } = m.type.scale ?? {};
  if (ratios.length === 0) return null;
  const bad = ratios.map((r, i) => ({ r, from: sizesPx[i], to: sizesPx[i + 1] })).filter((x) => x.r < t.minStepRatio);
  if (bad.length === 0) {
    return makeFinding(rule, m.width, "pass", `Every step between neighboring sizes is at least ${t.minStepRatio} times.`);
  }
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(bad.length, "step")} between neighboring sizes below ${t.minStepRatio} times.`,
    bad.slice(0, 5).map((x) => `${x.from} px to ${x.to} px is ${x.r} times`),
  );
}

function hierarchy(rule, m) {
  if (!m.type) return null;
  const headings = m.type.headings ?? [];
  const inverted = [];
  for (const high of headings) {
    for (const low of headings) {
      if (high.level < low.level && high.sizePx < low.sizePx) inverted.push([high, low]);
    }
  }
  if (inverted.length === 0) return makeFinding(rule, m.width, "pass", "No heading is smaller than a lower level heading.");
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(inverted.length, "heading pair")} where a higher level renders smaller than a lower level.`,
    inverted.slice(0, 5).map(([h, l]) => `h${h.level} (${h.sizePx} px) is smaller than h${l.level} (${l.sizePx} px)`),
  );
}

function headingRag(rule, m) {
  if (!m.type) return null;
  const bad = (m.type.headings ?? []).filter((h) => h.lines >= 2 && h.lastLineWords === 1);
  if (bad.length === 0) return makeFinding(rule, m.width, "pass", "No heading ends on a line with a single word.");
  return makeFinding(
    rule,
    m.width,
    "hint",
    `${plural(bad.length, "heading")} wrap${bad.length === 1 ? "s" : ""} to a last line with one word.`,
    bad.slice(0, 5).map((h) => `${clip(h.selector)}: ${h.lines} lines, last line has 1 word`),
  );
}

export const typeEvaluators = {
  "type.families": families,
  "type.fallback": fallback,
  "type.line-length": lineLength,
  "type.body-size": bodySize,
  "type.line-height": lineHeight,
  "type.scale": scale,
  "type.hierarchy": hierarchy,
  "type.heading-rag": headingRag,
};
