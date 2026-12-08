import { makeFinding } from "../finding.mjs";
import { listed } from "../evidence.mjs";

const plural = (n, one, many) => (n === 1 ? one : many);

// Exact comparisons, no cutoff. What was not compared (no Brand tokens, no color read, no text, a raster) is
// noted by the measurer; the evaluators then return null, never a vacuous pass.

function fit(rule, m) {
  const r = m.piece;
  if (!r) return null;
  const canvas = `${r.width}x${r.height}`;
  if (r.raster) {
    if (!r.natural) return null;
    if (r.natural.width !== r.width || r.natural.height !== r.height) {
      return makeFinding(rule, m.width, "hint", `The image is ${r.natural.width}x${r.natural.height}, not the declared ${canvas}.`);
    }
    return makeFinding(rule, m.width, "pass", `The image is the declared ${canvas}.`);
  }
  if (!r.overflow) return null;
  const parts = [];
  if (r.overflow.right > 0) parts.push(`${r.overflow.right} px to the right`);
  if (r.overflow.bottom > 0) parts.push(`${r.overflow.bottom} px below`);
  if (parts.length) {
    return makeFinding(rule, m.width, "hint", `The content runs past the ${canvas} canvas and is cut from the image: ${parts.join(", ")}.`);
  }
  return makeFinding(rule, m.width, "pass", `The content fits the ${canvas} canvas.`);
}

function palette(rule, m) {
  const r = m.piece;
  if (!r || !Array.isArray(r.offBrand) || !Array.isArray(r.colors) || r.colors.length === 0) return null;
  if (r.offBrand.length) {
    return makeFinding(
      rule,
      m.width,
      "hint",
      `${r.offBrand.length} ${plural(r.offBrand.length, "color is not a Brand color.", "colors are not Brand colors.")}`,
      listed(r.offBrand.map((c) => `${c.hex} on ${c.where.join(", ")}`)),
    );
  }
  return makeFinding(rule, m.width, "pass", "Every color read from the piece is a Brand color.");
}

function fonts(rule, m) {
  const r = m.piece;
  if (!r || !Array.isArray(r.offBrandFonts) || !Array.isArray(r.families) || r.families.length === 0) return null;
  if (r.offBrandFonts.length) {
    const n = r.offBrandFonts.length;
    return makeFinding(rule, m.width, "hint", `${n} ${plural(n, "font family is not a Brand font", "font families are not Brand fonts")}: ${r.offBrandFonts.join(", ")}.`);
  }
  return makeFinding(rule, m.width, "pass", "Every font family rendered is a Brand font.");
}

function symbol(rule, m) {
  const r = m.piece;
  if (!r || !r.symbol) return null;
  if (r.symbol.file === null) {
    return makeFinding(rule, m.width, "hint", "The piece shows no Brand symbol file (an img, an SVG image or use, or a CSS background that points to it).");
  }
  return makeFinding(rule, m.width, "pass", `The piece shows the Brand symbol (${r.symbol.file}) at ${r.symbol.px} px.`);
}

export const pieceEvaluators = {
  "piece.fit": fit,
  "piece.palette": palette,
  "piece.fonts": fonts,
  "piece.symbol": symbol,
};
