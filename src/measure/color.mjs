import fs from "node:fs/promises";
import { pageTiles } from "./tiles.mjs";

let script;
let contrast;

const toDataUrl = (buf) => `data:image/png;base64,${buf.toString("base64")}`;

// The color reports of the tiles of one page, in order, as one report. Area and text chroma come from the
// first part (area is the first view, which lies in the first tile). Contrast rows are merged by element:
// the first row whose box is not outside its tile, else the first row. Then, as on one screenshot, fails
// sorted by ratio and the five lowest passes. Notes are kept once each, in order, then one note with the
// uncertain rows of all parts summed. Pure.
export function mergeColorReports(parts) {
  const byElement = new Map();
  for (const { report } of parts) {
    for (const row of report.contrast) {
      const kept = byElement.get(row.el);
      if (!kept || (kept.outside && !row.outside)) {
        byElement.set(row.el, row);
      }
    }
  }
  const rows = [...byElement.values()].map(({ el, outside, ...row }) => row);
  rows.sort((a, b) => a.ratio - b.ratio);
  const notes = [];
  for (const { report } of parts) {
    for (const n of report.notes) {
      if (!notes.includes(n)) notes.push(n);
    }
  }
  const uncertain = parts.reduce((sum, { report }) => sum + (report.uncertain ?? 0), 0);
  if (uncertain > 0) {
    notes.push(
      `${uncertain} text element${uncertain === 1 ? "" : "s"} failed against the computed background but could not be checked against the screenshot; reported as uncertain, not as a fail.`,
    );
  }
  return {
    area: parts[0].report.area,
    contrast: [...rows.filter((r) => !r.pass), ...rows.filter((r) => r.pass).slice(0, 5)],
    textChroma: parts[0].report.textChroma,
    notes,
  };
}

// Measures color from the rendered page: dominant areas from screenshot pixels of the first view,
// text contrast from computed styles (with transparency composited) and, where styles cannot tell, from
// the pixels of the tile the text sits in. ctx.rules: the run's color rules; the roles and marks lists of a
// color.contrast threshold (ES5) say which text counts as a warning (row.warning).
export async function measureColor(page, ctx = {}) {
  script ??= await fs.readFile(new URL("./in-page/color.js", import.meta.url), "utf8");
  contrast ??= await fs.readFile(new URL("./in-page/contrast.js", import.meta.url), "utf8");
  const lists = (ctx.rules ?? []).find((r) => r.measure === "color.contrast" && Array.isArray(r.threshold?.marks))?.threshold;
  const warn = { roles: lists?.roles ?? [], marks: lists?.marks ?? [] };
  const run = (dataUrl, cssWidth, tile) =>
    page.evaluate(
      `(${script})(${JSON.stringify(dataUrl)}, ${cssWidth}, ${contrast}, ${JSON.stringify(tile)}, ${JSON.stringify(warn)})`,
    );

  const { tiles, notes: extra } = await pageTiles(page, page.viewportSize()?.width);
  let parts;
  try {
    parts = [];
    for (const tile of tiles) {
      const buf = await page.screenshot({ type: "png", fullPage: true, clip: tile });
      const report = await run(toDataUrl(buf), tile.width, { offsetY: tile.y, heightPx: tile.height });
      parts.push({ report });
    }
  } catch {
    const vp = page.viewportSize();
    const w = vp?.width ?? tiles[0].width;
    const buf = await page.screenshot({ type: "png" });
    parts = [{ report: await run(toDataUrl(buf), w, { offsetY: 0 }) }];
    extra.push("Full-page capture failed; fell back to the first viewport only.");
  }
  const report = mergeColorReports(parts);
  report.notes.push(...extra);
  // GR10: the Brand colors travel with the report so the evaluator can compare them with the area entries.
  if ((ctx.rules ?? []).some((r) => r.measure === "color.brand")) {
    report.brand = ctx.brand?.colors ?? [];
    if (report.brand.length === 0) {
      report.notes.push("LAZULI.md has no Brand Color lines, so the brand in the first view was not checked.");
    }
  }
  return report;
}
