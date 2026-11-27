import fs from "node:fs/promises";

const MAX_HEIGHT = 10000;
const MAX_WIDTH = 4000;

let script;
let contrast;

async function capture(page, clip) {
  const buf = await page.screenshot({ type: "png", fullPage: true, clip });
  return `data:image/png;base64,${buf.toString("base64")}`;
}

// Measures color from the rendered page: dominant areas from screenshot pixels,
// text contrast from computed styles (with transparency composited).
export async function measureColor(page) {
  script ??= await fs.readFile(new URL("./in-page/color.js", import.meta.url), "utf8");
  contrast ??= await fs.readFile(new URL("./in-page/contrast.js", import.meta.url), "utf8");
  const run = (dataUrl, cssWidth) =>
    page.evaluate(`(${script})(${JSON.stringify(dataUrl)}, ${cssWidth}, ${contrast})`);

  const size = await page.evaluate(() => ({
    w: Math.max(document.documentElement.scrollWidth, innerWidth),
    h: Math.max(document.documentElement.scrollHeight, innerHeight),
  }));
  const width = Math.min(size.w, MAX_WIDTH);
  const height = Math.min(size.h, MAX_HEIGHT);
  const clipped = width < size.w || height < size.h;
  const extra = [];
  if (clipped) {
    extra.push(
      `Page is larger than ${MAX_WIDTH}x${MAX_HEIGHT}px; pixel measurements cover only the top-left part.`,
    );
  }
  let report;
  try {
    report = await run(await capture(page, { x: 0, y: 0, width, height }), width);
  } catch {
    const vp = page.viewportSize();
    const w = vp?.width ?? width;
    const buf = await page.screenshot({ type: "png" });
    report = await run(`data:image/png;base64,${buf.toString("base64")}`, w);
    extra.push("Full-page capture failed; fell back to the first viewport only.");
  }
  report.notes.push(...extra);
  return report;
}
